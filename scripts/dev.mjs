#!/usr/bin/env node
/**
 * 一个命令同时启动 Next 开发服务器（127.0.0.1:3084）与本地 Python 计算服务（127.0.0.1:8765）。
 * 任一子进程退出或 Ctrl+C 时，停止另一侧，避免留下孤儿进程。
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'apps', 'web');
let nextBin;
try {
  const require = createRequire(import.meta.url);
  nextBin = require.resolve('next/dist/bin/next', { paths: [webDir] });
} catch {
  console.error('[dev] 找不到 Next.js，请先在仓库根目录运行 pnpm install。');
  process.exit(1);
}

const children = [];
let shuttingDown = false;

function killChild(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    killer.on('error', () => {
      try {
        child.kill();
      } catch {
        /* 已退出 */
      }
    });
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      /* 已退出 */
    }
  }
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const { child } of children) killChild(child);
  setTimeout(() => process.exit(code), 600).unref();
}

function start(name, command, args, options) {
  const child = spawn(command, args, { ...options, stdio: 'inherit', env: { ...process.env, ...(options.env ?? {}) } });
  children.push({ name, child });
  child.on('error', (error) => {
    console.error(`[dev] ${name} 启动失败：${error.message}`);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    console.error(`[dev] ${name} 已退出（code=${code ?? 'null'} signal=${signal ?? 'null'}）。`);
    shutdown(code ?? 1);
  });
  return child;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

start('ml', process.execPath, [join(root, 'apps', 'model', 'scripts', 'start.mjs')], { cwd: root });
start('web', process.execPath, [nextBin, 'dev', '-H', '127.0.0.1', '-p', '3084'], {
  cwd: webDir,
  env: { NEXT_TELEMETRY_DISABLED: '1' },
});
