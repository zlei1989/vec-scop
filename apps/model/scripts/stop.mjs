#!/usr/bin/env node
/** 停止由 pnpm dev:ml 启动、写入 data/ml-service.pid 的本地计算服务。 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const modelRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(modelRoot, '..', '..');
const dataDir = process.env.LABELING_DATA_DIR?.trim()
  ? resolve(process.env.LABELING_DATA_DIR)
  : join(repoRoot, 'data');
const pidFile = join(dataDir, 'ml-service.pid');
if (!existsSync(pidFile)) {
  console.error(`[ml] 未找到 ${pidFile}（服务未通过 pnpm dev:ml 启动，或已停止）。`);
  process.exit(1);
}
const pid = Number(readFileSync(pidFile, 'utf8').trim());
if (!Number.isInteger(pid) || pid <= 0) {
  console.error(`[ml] pid 文件内容无效：${pidFile}`);
  process.exit(1);
}
const base =
  process.env.LABELING_ML_URL?.trim()?.replace(/\/+$/, '') ||
  `http://127.0.0.1:${process.env.LABELING_ML_PORT?.trim() || '8765'}`;

let health;
try {
  const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5_000) });
  health = await response.json();
} catch {
  console.error(`[ml] 无法访问 ${base} 上的本地计算服务（可能已停止，pid 文件陈旧）。未结束任何进程。`);
  process.exit(1);
}
if (health?.service !== 'labeling-ml') {
  console.error(`[ml] ${base} 不是本工作台的本地计算服务；未结束任何进程。`);
  process.exit(1);
}
if (health?.pid !== undefined && Number(health.pid) !== pid) {
  console.error(`[ml] pid 文件（${pid}）与服务报告（${health.pid}）不一致；未结束任何进程。`);
  process.exit(1);
}
try {
  process.kill(pid);
} catch (error) {
  console.error(`[ml] 结束进程 ${pid} 失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
let stopped = false;
for (let attempt = 0; attempt < 25; attempt += 1) {
  await new Promise((resolveWait) => setTimeout(resolveWait, 200));
  try {
    await fetch(`${base}/health`, { signal: AbortSignal.timeout(500) });
  } catch {
    stopped = true;
    break;
  }
}
if (existsSync(pidFile)) rmSync(pidFile, { force: true });
console.log(
  stopped
    ? `[ml] 已停止本地计算服务（pid ${pid}）。`
    : `[ml] 已请求停止 pid ${pid}，但服务仍可访问 ${base}；请检查终端后手动结束进程。`,
);
process.exit(stopped ? 0 : 1);
