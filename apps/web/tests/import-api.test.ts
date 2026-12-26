import type { SnapshotResponse } from '@vec-scope/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as postSnapshot } from '../app/api/snapshots/route';
import { isolateDataDir, jsonRequest, readJson } from './helpers';

let env: ReturnType<typeof isolateDataDir>;

beforeEach(() => {
  env = isolateDataDir();
});

afterEach(() => {
  env.restore();
});

describe('JSONL 导入', () => {
  it('区分有效记录与无效行，并保留来源行号和原始 JSON', async () => {
    const text = [
      '{"id":"a","content":"第一条"}',
      'not json',
      '',
      '[1,2]',
      '{"id":"b","content":"第二条"}',
      '',
    ].join('\n');

    const response = await postSnapshot(
      jsonRequest('http://localhost/api/snapshots', {
        text,
        filename: 'sample.jsonl',
        sourceKind: 'upload',
        businessIdField: 'id',
      }),
    );
    expect(response.status).toBe(201);
    const { snapshot } = await readJson<SnapshotResponse>(response);

    expect(snapshot.stats).toMatchObject({
      totalLines: 5,
      validRecords: 2,
      invalidLines: 3,
      emptyLines: 1,
      invalidJsonLines: 1,
      nonObjectLines: 1,
    });
    expect(snapshot.records.map((record) => [record.lineNumber, record.businessId])).toEqual([
      [1, 'a'],
      [5, 'b'],
    ]);
    expect(snapshot.records[0]?.rawJson).toBe('{"id":"a","content":"第一条"}');
    expect(snapshot.records[0]?.data).toEqual({ id: 'a', content: '第一条' });
    expect(snapshot.records[1]?.lineNumber).toBe(5);
    expect(snapshot.validation.invalidLines.map((line) => [line.lineNumber, line.reason])).toEqual([
      [2, 'invalid_json'],
      [3, 'empty'],
      [4, 'not_object'],
    ]);
    expect(snapshot.filename).toBe('sample.jsonl');
    expect(snapshot.sourceKind).toBe('upload');
    expect(snapshot.businessIdField).toBe('id');
    expect(snapshot.createdAt).toBeTruthy();
  });

  it('支持嵌套业务 ID 路径；重复只警告，不覆盖任何记录', async () => {
    const text = [
      '{"meta":{"orderId":"A-1"},"content":"x"}',
      '{"meta":{"orderId":"A-2"},"content":"y"}',
      '{"meta":{"orderId":"A-1"},"content":"z"}',
      '{"meta":{},"content":"w"}',
      '{"meta":{"orderId":0},"content":"zero"}',
      '{"meta":{"orderId":0},"content":"zero again"}',
    ].join('\n');

    const response = await postSnapshot(
      jsonRequest('http://localhost/api/snapshots', {
        text,
        sourceKind: 'paste',
        businessIdField: 'meta.orderId',
      }),
    );
    expect(response.status).toBe(201);
    const { snapshot } = await readJson<SnapshotResponse>(response);

    expect(snapshot.records.map((record) => record.lineNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(snapshot.records.map((record) => record.businessId)).toEqual([
      'A-1',
      'A-2',
      'A-1',
      null,
      '0',
      '0',
    ]);
    expect(snapshot.validation.duplicateBusinessIds).toEqual([
      { businessId: 'A-1', lineNumbers: [1, 3] },
      { businessId: '0', lineNumbers: [5, 6] },
    ]);
    expect(snapshot.stats).toMatchObject({
      validRecords: 6,
      invalidLines: 0,
      duplicateBusinessIdGroups: 2,
      duplicateBusinessIdRecords: 4,
    });
  });

  it('兼容 UTF-8 BOM 与 CRLF，行号仍按原始来源计数', async () => {
    const text =
      '\uFEFF{"id":"r1","content":"第一行"}\r\n\r\n{"id":"r2","content":"第二行"}\r\n';
    const response = await postSnapshot(
      jsonRequest('http://localhost/api/snapshots', {
        text,
        filename: 'crlf.jsonl',
        sourceKind: 'upload',
        businessIdField: 'id',
      }),
    );
    expect(response.status).toBe(201);
    const { snapshot } = await readJson<SnapshotResponse>(response);

    expect(snapshot.stats).toMatchObject({
      totalLines: 3,
      validRecords: 2,
      invalidLines: 1,
      emptyLines: 1,
    });
    expect(snapshot.records.map((record) => record.lineNumber)).toEqual([1, 3]);
    expect(snapshot.records.map((record) => record.businessId)).toEqual(['r1', 'r2']);
    expect(snapshot.records[0]?.rawJson).toBe('{"id":"r1","content":"第一行"}');
    expect(snapshot.validation.invalidLines[0]).toMatchObject({
      lineNumber: 2,
      reason: 'empty',
    });
  });
});
