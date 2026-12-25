import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { ZodType } from 'zod';
import { atomicWrite } from './fs-safe';
import { getDataDir } from './paths';

/**
 * 一份「每个实体一个 JSON 文件、写一次不可覆盖」的本地集合。
 *
 * 读取按需抛出解析/校验错误（调用方可以用作损坏诊断）；列表则跳过损坏文件，
 * 避免一个坏文件阻断整个集合。以上两点是所有不可变集合共享的 corruption policy，
 * 具体集合只提供 schema 与路径函数。
 */
export interface ImmutableJsonCollection<T> {
  read(id: string, dataDir?: string): T | null;
  write(value: T, dataDir?: string): void;
  list(dataDir?: string): T[];
  listIds(dataDir?: string): string[];
}

export interface ImmutableJsonCollectionOptions<T> {
  schema: ZodType<T>;
  fileFor: (id: string, dataDir: string) => string;
  dirFor: (dataDir: string) => string;
  idOf: (value: T) => string;
  existsMessage: (value: T) => string;
}

export function createImmutableJsonCollection<T extends { createdAt: string; id: string }>(
  options: ImmutableJsonCollectionOptions<T>,
): ImmutableJsonCollection<T> {
  const { schema, fileFor, dirFor, idOf, existsMessage } = options;

  function read(id: string, dataDir: string): T | null {
    let file: string;
    try {
      file = fileFor(id, dataDir);
    } catch {
      return null;
    }
    if (!existsSync(file)) return null;
    const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    return schema.parse(JSON.parse(raw));
  }

  function listIds(dataDir: string): string[] {
    try {
      return readdirSync(dirFor(dataDir))
        .filter((name) => name.endsWith('.json'))
        .map((name) => name.slice(0, -'.json'.length));
    } catch {
      return [];
    }
  }

  function list(dataDir: string): T[] {
    const items: T[] = [];
    for (const id of listIds(dataDir)) {
      try {
        const item = read(id, dataDir);
        if (item) items.push(item);
      } catch {
        /* 坏文件不出现在列表里；读取单个已知文件仍可得到明确错误。 */
      }
    }
    return items.sort(
      (left, right) =>
        right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
    );
  }

  function write(value: T, dataDir: string): void {
    const parsed = schema.parse(value);
    const file = fileFor(idOf(parsed), dataDir);
    if (existsSync(file)) throw new Error(existsMessage(parsed));
    atomicWrite(file, JSON.stringify(parsed, null, 2));
  }

  return {
    read: (id, dataDir = defaultDataDir()) => read(id, dataDir),
    write: (value, dataDir = defaultDataDir()) => write(value, dataDir),
    list: (dataDir = defaultDataDir()) => list(dataDir),
    listIds: (dataDir = defaultDataDir()) => listIds(dataDir),
  };
}

function defaultDataDir(): string {
  return getDataDir();
}
