import type { SnapshotResponse } from '@vec-scope/contracts';
import { formatFieldValue, getFieldText, readFieldPath } from '@vec-scope/api';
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

describe('字段取值', () => {
  it('缺失值返回 undefined，不把 undefined/null 变成字符串；点路径与数组下标稳定可读', () => {
    const record = {
      count: 42,
      zero: 0,
      flag: false,
      empty: '',
      nothing: null,
      nested: { value: '深' },
      list: ['a', 'b'],
      dotted: { 'a.b': '点键' },
      rows: [{ name: '第一行' }],
    };

    expect(getFieldText(record, 'missing')).toBeUndefined();
    expect(getFieldText(record, 'nothing')).toBeUndefined();
    expect(getFieldText(record, 'nested.missing')).toBeUndefined();
    expect(getFieldText(record, 'count')).toBe('42');
    expect(getFieldText(record, 'zero')).toBe('0');
    expect(getFieldText(record, 'flag')).toBe('false');
    expect(getFieldText(record, 'empty')).toBe('');
    expect(getFieldText(record, 'nested.value')).toBe('深');
    expect(getFieldText(record, 'list')).toBe('["a","b"]');
    expect(getFieldText(record, 'dotted.a.b')).toBe('点键');
    expect(getFieldText(record, 'rows.0.name')).toBe('第一行');
    expect(readFieldPath(record, 'nested.value')).toBe('深');
    expect(formatFieldValue(undefined)).toBeUndefined();
    expect(formatFieldValue(null)).toBeUndefined();
  });
});

describe('字段发现', () => {
  it('发现顶层与嵌套字段，给出填充率、示例，并忽略无效行', async () => {
    const longValue = '长'.repeat(100);
    const text = [
      '{"title":"支付费率","content":"产品正文","meta":{"docType":"产品资料"},"tags":["a","b"]}',
      '{"title":"","content":"接口联调","meta":{"docType":"项目开发"},"extra":{"n":123}}',
      '{"content":"   ","meta":{"docType":null}}',
      `{"title":"第一行\\n第二行","content":"含换行","note":"第一行\\n第二行  ","long":"${longValue}"}`,
      'not json',
    ].join('\n');

    const response = await postSnapshot(
      jsonRequest('http://localhost/api/snapshots', { text, sourceKind: 'paste' }),
    );
    expect(response.status).toBe(201);
    const { snapshot } = await readJson<SnapshotResponse>(response);

    expect(snapshot.records).toHaveLength(4);
    expect(snapshot.fields.map((field) => field.path)).toEqual([
      'title',
      'content',
      'meta.docType',
      'tags',
      'extra.n',
      'note',
      'long',
    ]);

    const byPath = Object.fromEntries(snapshot.fields.map((field) => [field.path, field]));
    expect(byPath.title).toMatchObject({ fillCount: 2, example: '支付费率' });
    expect(byPath.title?.fillRate).toBeCloseTo(0.5, 10);
    expect(byPath.content).toMatchObject({ fillCount: 3, example: '产品正文' });
    expect(byPath.content?.fillRate).toBeCloseTo(0.75, 10);
    expect(byPath['meta.docType']).toMatchObject({ fillCount: 2, example: '产品资料' });
    expect(byPath['meta.docType']?.fillRate).toBeCloseTo(0.5, 10);
    expect(byPath.tags).toMatchObject({ fillCount: 1, example: '["a","b"]' });
    expect(byPath['extra.n']).toMatchObject({ fillCount: 1, example: '123' });
    expect(byPath.note).toMatchObject({ fillCount: 1, example: '第一行 第二行' });
    expect(byPath.long?.example).toHaveLength(80);
    expect(byPath.long?.example?.endsWith('…')).toBe(true);
    expect(snapshot.stats).toMatchObject({ fieldCount: 7, validRecords: 4, invalidLines: 1 });
  });
});
