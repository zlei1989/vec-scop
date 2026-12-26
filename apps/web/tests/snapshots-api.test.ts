import type {
  Snapshot,
  SnapshotListResponse,
  SnapshotResponse,
} from '@vec-scope/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as listSnapshots, POST as postSnapshot } from '../app/api/snapshots/route';
import { isolateDataDir, jsonRequest, readJson } from './helpers';

let env: ReturnType<typeof isolateDataDir>;

beforeEach(() => {
  env = isolateDataDir();
});

afterEach(() => {
  env.restore();
});

async function importText(text: string): Promise<Snapshot> {
  const response = await postSnapshot(
    jsonRequest('http://localhost/api/snapshots', {
      text,
      filename: 'orders.jsonl',
      sourceKind: 'upload',
      businessIdField: 'id',
    }),
  );
  expect(response.status).toBe(201);
  return (await readJson<SnapshotResponse>(response)).snapshot;
}

async function fetchSnapshot(id: string): Promise<Response> {
  const { GET } = await import('../app/api/snapshots/[id]/route');
  return GET(new Request(`http://localhost/api/snapshots/${id}`), {
    params: Promise.resolve({ id }),
  });
}

async function list(): Promise<SnapshotListResponse> {
  const response = await listSnapshots(new Request('http://localhost/api/snapshots'));
  expect(response.status).toBe(200);
  return readJson<SnapshotListResponse>(response);
}

describe('快照列表与不可变性', () => {
  it('每次导入生成新快照；重新上传不覆盖旧快照，列表只返回摘要', async () => {
    const first = await importText('{"id":"a"}\n{"id":"b"}\n');
    const second = await importText('{"id":"c"}\n');
    expect(first.id).not.toBe(second.id);

    const listed = await list();
    expect(listed.snapshots.map((item) => item.id).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    expect(listed.snapshots.every((item) => !('records' in item))).toBe(true);
    expect(listed.snapshots.find((item) => item.id === second.id)?.stats.validRecords).toBe(1);

    expect((await readJson<SnapshotResponse>(await fetchSnapshot(first.id))).snapshot).toEqual(first);

    const third = await importText('{"id":"a"}\n{"id":"b"}\n');
    expect(third.id).not.toBe(first.id);
    expect((await readJson<SnapshotResponse>(await fetchSnapshot(first.id))).snapshot).toEqual(first);
    expect((await list()).snapshots).toHaveLength(3);
  });

  it('重启后仍可从磁盘读取；未知或越界的快照 id 返回 404', async () => {
    const first = await importText('{"id":"a","content":"持久化"}\n');

    vi.resetModules();
    const { GET: listAfterRestart } = await import('../app/api/snapshots/route');

    const response = await fetchSnapshot(first.id);
    expect(response.status).toBe(200);
    expect((await readJson<SnapshotResponse>(response)).snapshot).toEqual(first);

    const afterRestart = await listAfterRestart(
      new Request('http://localhost/api/snapshots'),
    );
    expect(afterRestart.status).toBe(200);
    expect((await readJson<SnapshotListResponse>(afterRestart)).snapshots[0]?.id).toBe(first.id);

    const missing = await fetchSnapshot('snap_does-not-exist');
    expect(missing.status).toBe(404);
    expect((await readJson<{ error: string }>(missing)).error).toContain('快照不存在');

    const traversal = await fetchSnapshot('../../package.json');
    expect(traversal.status).toBe(404);
  });
});
