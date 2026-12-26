#!/usr/bin/env node
/**
 * 启动本地 Python 计算服务（仅 127.0.0.1）。
 *
 * 默认使用 apps/model/.venv 与 apps/model/models/Qwen3-Embedding-0.6B；
 * 也兼容仍放在仓库根的 .venv 与 models/Qwen3-Embedding-0.6B。
 * 在 worktree 里跑真实模型时用：
 *   $env:LABELING_PYTHON = 'D:\path\to\repo\apps\model\.venv\Scripts\python.exe'
 *   $env:LABELING_MODEL_PATH = 'D:\path\to\repo\apps\model\models\Qwen3-Embedding-0.6B'
 * 环境变量 LABELING_ML_PORT 可覆盖端口（默认 8765）。
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const modelRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(modelRoot, '..', '..');

function resolvePython() {
  const explicit = process.env.LABELING_PYTHON?.trim();
  if (explicit) return explicit;
  const execPath = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'];
  const candidates = [
    join(modelRoot, '.venv', ...execPath),
    join(repoRoot, '.venv', ...execPath),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

const python = resolvePython();
if (!python) {
  const defaultVenv =
    process.platform === 'win32'
      ? join(modelRoot, '.venv', 'Scripts', 'python.exe')
      : join(modelRoot, '.venv', 'bin', 'python');
  console.error(
    [
      '[ml] 找不到默认虚拟环境 Python：' + defaultVenv,
      '请按 docs/qwen-local-runtime.md 准备 apps/model/.venv，或设置 LABELING_PYTHON 指向已有解释器（也兼容仓库根 .venv）。',
      '工作树中可复用主仓库环境：',
      "  $env:LABELING_PYTHON = 'D:\\Github\\数据打标\\apps\\model\\.venv\\Scripts\\python.exe'",
      "  $env:LABELING_MODEL_PATH = 'D:\\Github\\数据打标\\apps\\model\\models\\Qwen3-Embedding-0.6B'",
    ].join('\n'),
  );
  process.exit(1);
}
if (process.env.LABELING_PYTHON?.trim() && /[\\/]/.test(python) && !existsSync(python)) {
  console.error(`[ml] LABELING_PYTHON 指向的解释器不存在：${python}`);
  process.exit(1);
}

const modelPath = process.env.LABELING_MODEL_PATH?.trim()
  || [
    join(modelRoot, 'models', 'Qwen3-Embedding-0.6B'),
    join(repoRoot, 'models', 'Qwen3-Embedding-0.6B'),
  ].find((candidate) => existsSync(candidate))
  || join(repoRoot, 'models', 'Qwen3-Embedding-0.6B');
if (!existsSync(modelPath)) {
  console.warn(
    `[ml] 模型目录不存在：${modelPath}\n` +
      '[ml] 服务仍会启动并通过 /health 报告问题；请设置 LABELING_MODEL_PATH 指向本地 Qwen3-Embedding-0.6B。',
  );
}

const env = {
  ...process.env,
  PYTHONUTF8: '1',
  PYTHONIOENCODING: 'utf-8',
  LABELING_ML_PORT: process.env.LABELING_ML_PORT?.trim() || '8765',
  LABELING_MODEL_PATH: modelPath,
};
const child = spawn(python, [join(modelRoot, 'run.py')], {
  cwd: repoRoot,
  stdio: 'inherit',
  env,
});

child.on('error', (error) => {
  console.error(`[ml] 无法启动 Python 计算服务（${python}）：${error.message}`);
  console.error('[ml] 请确认 LABELING_PYTHON 正确，且已安装 apps/model/requirements.txt 中的依赖。');
  process.exit(1);
});
child.on('exit', (code, signal) => {
  if (signal) console.error(`[ml] 计算服务被信号 ${signal} 终止。`);
  process.exit(code ?? (signal ? 1 : 0));
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (child.exitCode === null) child.kill(signal);
  });
}
