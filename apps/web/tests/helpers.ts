import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 每个测试使用独立的数据目录；被测服务每次读写都从环境变量解析目录。 */
export function isolateDataDir(): { dir: string; restore: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'labeling-workbench-test-'));
  const previous = process.env.LABELING_DATA_DIR;
  process.env.LABELING_DATA_DIR = dir;
  return {
    dir,
    restore: () => {
      if (previous === undefined) delete process.env.LABELING_DATA_DIR;
      else process.env.LABELING_DATA_DIR = previous;
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function jsonRequest(url: string, body: unknown, method = 'POST'): Request {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function readJson<T = Record<string, unknown>>(response: Response): Promise<T> {
  return (await response.json()) as T;
}
