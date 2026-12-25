import { RUN_STAGE_ORDER, type RunRecord, type RunStageName } from '@workbench/contracts';
import { readRun } from '@workbench/core';
import { describeError, nowIso, persistRun, runStage, stageOf } from './run-stages';

/** 单进程串行 runner：任务去重、阶段边界、协作式取消与重启/中断对账。 */
/** ---------- 后台串行队列（globalThis 以便 Next dev 的模块重载不丢状态） ---------- */

export interface RunnerState {
  active: Set<string>;
  cancelRequested: Set<string>;
  queue: Array<{ id: string; resolve: () => void }>;
  running: boolean;
}

const RUNNER_KEY = Symbol.for('labeling-workbench.run-runner.v1');

export function runnerState(): RunnerState {
  const holder = globalThis as unknown as Record<symbol, RunnerState | undefined>;
  let state = holder[RUNNER_KEY];
  if (!state) {
    state = { active: new Set<string>(), cancelRequested: new Set<string>(), queue: [], running: false };
    holder[RUNNER_KEY] = state;
  }
  // 热重载可能读到旧形状；补上协作式取消集合。
  if (!state.cancelRequested) state.cancelRequested = new Set<string>();
  return state;
}

export function kickRun(id: string): boolean {
  const state = runnerState();
  if (state.active.has(id)) return false;
  state.active.add(id);
  state.queue.push({ id, resolve: () => undefined });
  void pumpRunner(state);
  return true;
}

async function pumpRunner(state: RunnerState): Promise<void> {
  if (state.running) return;
  state.running = true;
  try {
    while (state.queue.length > 0) {
      const job = state.queue.shift()!;
      try {
        await executeRun(job.id);
      } catch (error) {
        console.error('[runs] 运行任务出现未捕获错误', error);
      } finally {
        state.active.delete(job.id);
        state.cancelRequested.delete(job.id);
        job.resolve();
      }
    }
  } finally {
    state.running = false;
  }
}

function markStageFailed(run: RunRecord, name: RunStageName, error: unknown): void {
  const stage = stageOf(run, name);
  const time = nowIso();
  stage.status = 'failed';
  stage.error = describeError(error);
  stage.detail = null;
  stage.finishedAt = time;
  stage.durationMs = stage.startedAt
    ? Math.max(0, Date.parse(time) - Date.parse(stage.startedAt))
    : null;
  run.status = 'failed';
  run.failedStage = name;
  run.error = stage.error;
  persistRun(run);
}

function cancelRequested(run: RunRecord): boolean {
  if (runnerState().cancelRequested.has(run.id)) return true;
  if (run.cancelRequestedAt) return true;
  const latest = readRun(run.id);
  if (latest?.cancelRequestedAt) {
    run.cancelRequestedAt = latest.cancelRequestedAt;
    return true;
  }
  return false;
}

/**
 * 协作式取消：当前阶段不会被中途打断，只在它完成/失败后的安全边界生效。
 * 已完成的阶段与缓存保留，未完成（含正在执行的阶段若从失败路径进入）标记为 cancelled。
 */
export function finalizeCancelled(run: RunRecord, at = nowIso()): void {
  for (const stage of run.stages) {
    if (stage.status === 'completed') continue;
    stage.status = 'cancelled';
    stage.detail = '用户已取消；在阶段边界停止，未完成阶段不再执行。';
    stage.error = null;
    stage.finishedAt = at;
    stage.durationMs = stage.startedAt
      ? Math.max(0, Date.parse(at) - Date.parse(stage.startedAt))
      : null;
  }
  run.status = 'cancelled';
  run.failedStage = null;
  run.error = null;
  run.cancelRequestedAt = run.cancelRequestedAt ?? at;
  persistRun(run);
}

async function executeRun(id: string): Promise<void> {
  const run = readRun(id);
  if (!run) return;
  if (run.status === 'completed' || run.status === 'cancelled') return;
  if (run.cancelRequestedAt) {
    finalizeCancelled(run);
    return;
  }
  run.status = 'running';
  run.failedStage = null;
  run.error = null;
  for (const stage of run.stages) {
    if (stage.status === 'running') {
      stage.status = 'pending';
      stage.progress = 0;
      stage.detail = null;
      stage.error = null;
      stage.startedAt = null;
      stage.finishedAt = null;
      stage.durationMs = null;
    }
  }
  persistRun(run);
  for (const name of RUN_STAGE_ORDER) {
    if (cancelRequested(run)) {
      finalizeCancelled(run);
      return;
    }
    try {
      await runStage(run, name);
    } catch (error) {
      if (cancelRequested(run)) {
        finalizeCancelled(run);
        return;
      }
      markStageFailed(run, name, error);
      return;
    }
  }
  run.status = 'completed';
  run.failedStage = null;
  run.error = null;
  persistRun(run);
}


export function reconcileOrphanedRun(run: RunRecord): RunRecord {
  if (run.status !== 'queued' && run.status !== 'running') return run;
  if (runnerState().active.has(run.id)) return run;
  if (run.cancelRequestedAt) {
    finalizeCancelled(run);
    return run;
  }
  const interrupted =
    run.stages.find((stage) => stage.status === 'running') ??
    run.stages.find((stage) => stage.status !== 'completed' && stage.status !== 'failed');
  const name: RunStageName = interrupted?.name ?? 'embed';
  const time = nowIso();
  const message =
    '本地服务在运行过程中重启或任务被中断，运行没有继续。已完成阶段的结果仍保存在本地缓存中，可以点击「重试失败阶段」从失败处继续。';
  for (const stage of run.stages) {
    if (stage.status === 'running') {
      stage.status = 'failed';
      stage.error = message;
      stage.finishedAt = time;
      stage.durationMs = stage.startedAt
        ? Math.max(0, Date.parse(time) - Date.parse(stage.startedAt))
        : null;
    }
  }
  const target = stageOf(run, name);
  if (target.status !== 'completed') {
    target.status = 'failed';
    target.error = message;
    target.finishedAt = target.finishedAt ?? time;
  }
  run.status = 'failed';
  run.failedStage = name;
  run.error = message;
  persistRun(run);
  return run;
}
