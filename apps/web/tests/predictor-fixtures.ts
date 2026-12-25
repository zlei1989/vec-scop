import { createRun, waitForRunToFinish } from '@workbench/api';
import type { CreateRunRequest, LabelDefinition, RunDetail } from '@workbench/contracts';
import { expect } from 'vitest';
import { actOnReview, getReview } from './review-test-helpers';
import { importSampleSnapshot } from './run-fixtures';

/**
 * 票 05 测试夹具：6 条记录、2 个类别各 3 条，用受控向量让冻结分类器的三个状态可复现。
 * 视角：正文（body，权重 1）+ 文档形态（kind，权重 0.5）；embedOverride 按文本给出受控向量。
 */

function unit(...values: number[]): number[] {
  const norm = Math.hypot(...values);
  return values.map((value) => value / norm);
}

const A_BODY = unit(1, 0, 0, 0);
const B_BODY = unit(0, 1, 0, 0);
const A_KIND = unit(0, 0, 1, 0);
const B_KIND = unit(0, 0, 0, 1);
const HALF = unit(1, 1, 0, 0);
const C_BODY = unit(0, 0, 1, 0);

export const PRODUCT_QUERY = '支付产品资料测试输入：功能、费率、适用场景与开通使用步骤。';
export const PROJECT_QUERY = '支付项目开发方案测试输入：需求分析、接口联调、开发排期与上线实施。';
export const AMBIGUOUS_QUERY = '支付产品资料与支付项目开发之间的测试输入。';
export const WEATHER_QUERY = '今天上海天气晴朗，最高气温二十六度。';

export const STANDARD_PRODUCT_LINES = [1, 2, 3];
export const STANDARD_PROJECT_LINES = [4, 5, 6];

export function controlledEmbed(text: string): number[] | undefined {
  // 标准夹具的正文（训练记录）
  if (/^支付产品资料第 \d+ 条：/.test(text)) return A_BODY;
  if (/^支付项目开发方案第 \d+ 条：/.test(text)) return B_BODY;
  // 标准夹具的文档形态字段与查询的 kind 字段
  if (text === '支付产品资料') return A_KIND;
  if (text === '支付项目开发') return B_KIND;
  if (text === '混合') return HALF;
  if (text === '天气') return C_BODY;
  // 标准夹具的查询正文
  if (text === PRODUCT_QUERY) return A_BODY;
  if (text === PROJECT_QUERY) return B_BODY;
  if (text === AMBIGUOUS_QUERY) return HALF;
  if (text === WEATHER_QUERY) return C_BODY;
  // 锚点错分夹具（单视角；第 4 维恒为 0，保持与假嵌入服务的 dimension=4 一致）
  if (text === '锚点对照 A1') return unit(1, 0, 0, 0);
  if (text === '锚点对照 A2') return unit(0.95, 0.31, 0, 0);
  if (text === '锚点 A 错位') return unit(0.2, 0.98, 0, 0);
  if (text === '锚点对照 B1') return unit(0, 1, 0, 0);
  if (text === '锚点对照 B2') return unit(0.1, 0.98, 0, 0);
  if (text === '锚点 B 错位') return unit(0.95, 0.31, 0, 0);
  return undefined;
}

export function standardRecords(): Array<Record<string, string>> {
  const records: Array<Record<string, string>> = [];
  for (let index = 0; index < 6; index += 1) {
    const product = index < 3;
    records.push({
      id: product ? `p${index + 1}` : `q${index - 2}`,
      body: product
        ? `支付产品资料第 ${index + 1} 条：功能介绍、费率、适用场景、开通与使用指引。`
        : `支付项目开发方案第 ${index + 1} 条：需求分析、接口联调、开发排期、里程碑、测试验收与上线实施。`,
      kind: product ? '支付产品资料' : '支付项目开发',
    });
  }
  return records;
}

export function standardJsonl(): string {
  return standardRecords()
    .map((record) => JSON.stringify(record))
    .join('\n');
}

export function mispredictionJsonl(): string {
  const bodies = [
    '锚点对照 A1',
    '锚点对照 A2',
    '锚点 A 错位',
    '锚点对照 B1',
    '锚点对照 B2',
    '锚点 B 错位',
  ];
  return bodies.map((body, index) => JSON.stringify({ id: `m${index + 1}`, body })).join('\n');
}

export const STANDARD_VIEWS: CreateRunRequest['views'] = [
  { name: '正文视角', fields: ['body'], weight: 1 },
  { name: '形态视角', fields: ['kind'], weight: 0.5 },
];

export const MISPREDICTION_VIEWS: CreateRunRequest['views'] = [
  { name: '正文视角', fields: ['body'], weight: 1 },
];

export function labelA() {
  return {
    name: '支付产品资料',
    definition: '介绍支付产品的功能、费率、适用场景与开通使用指引。',
    includeWhen: ['产品功能介绍', '费率与开通使用指引'],
    excludeWhen: ['开发排期与上线实施'],
  };
}

export function labelB() {
  return {
    name: '支付项目开发',
    definition: '支付项目开发方案，包含需求分析、接口联调与上线实施。',
    includeWhen: ['需求分析、开发排期与接口联调'],
    excludeWhen: ['产品功能介绍与费率说明'],
  };
}

export function standardRunRequest(snapshotId: string): CreateRunRequest {
  return {
    snapshotId,
    views: STANDARD_VIEWS,
    seed: 7,
    model: { device: 'cuda', batchSize: 4, maxCharsPerView: 500 },
    umap: { nNeighbors: 5, minDist: 0.1, nComponents: 4, metric: 'cosine' },
    visualization: { nNeighbors: 5, minDist: 0.15, metric: 'cosine' },
    hdbscan: {
      minClusterSize: 3,
      minSamples: 2,
      clusterSelectionMethod: 'eom',
      clusterSelectionEpsilon: 0,
      allowSingleCluster: false,
    },
  };
}

/** 导入标准夹具快照并跑完一次 4 阶段运行（受控假嵌入、假 UMAP/HDBSCAN）。 */
export async function createStandardRun(): Promise<RunDetail> {
  const snapshot = importSampleSnapshot(6, standardJsonl());
  const created = await createRun(standardRunRequest(snapshot.id));
  const run = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
  expect(run.status).toBe('completed');
  return run;
}

export async function createMispredictionRun(): Promise<RunDetail> {
  const snapshot = importSampleSnapshot(6, mispredictionJsonl());
  const created = await createRun({
    ...standardRunRequest(snapshot.id),
    views: MISPREDICTION_VIEWS,
  });
  const run = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
  expect(run.status).toBe('completed');
  return run;
}

/**
 * 在同一快照上再跑一次（同一配置）：新运行不复用旧簇标签（簇绑定为空），
 * 但数据集级的标签、行级覆写会按行身份保留。用于构造「锚点错位但 04 门禁通过」的夹具：
 * 第一次运行建立标签与行级确认；第二次运行的行覆写仍有效且簇未绑定标签 → 无 row-contradiction。
 */
export async function createMispredictionFollowUpRun(first: RunDetail): Promise<RunDetail> {
  const created = await createRun({
    ...standardRunRequest(first.snapshot.id),
    views: MISPREDICTION_VIEWS,
  });
  const run = await waitForRunToFinish(created.id, { timeoutMs: 15_000 });
  expect(run.status).toBe('completed');
  return run;
}

export function linesOfCluster(run: RunDetail, clusterId: number): number[] {
  return run.points
    .filter((point) => point.cluster === clusterId)
    .map((point) => point.lineNumber)
    .sort((left, right) => left - right);
}

/**
 * 用簇标签给两个标签建实体，再按行号人工覆写所有记录（避免依赖 HDBSCAN 簇的边界）。
 * 标准夹具：行 1–3 → A「支付产品资料」，行 4–6 → B「支付项目开发」。
 */
export async function confirmStandardLabels(
  run: RunDetail,
  options: { skipOverrideLine?: number; explicitUnclassifiedLine?: number } = {},
): Promise<{ labelA: LabelDefinition; labelB: LabelDefinition }> {
  const first = await actOnReview(run.id, {
    action: 'create-label',
    clusterId: 0,
    label: labelA(),
  });
  expect(first.status).toBe(200);
  const second = await actOnReview(run.id, {
    action: 'create-label',
    clusterId: 1,
    label: labelB(),
  });
  expect(second.status).toBe(200);
  const labels = second.body.review?.labels ?? [];
  const foundA = labels.find((label) => label.name === '支付产品资料');
  const foundB = labels.find((label) => label.name === '支付项目开发');
  expect(foundA).toBeDefined();
  expect(foundB).toBeDefined();
  if (options.skipOverrideLine !== undefined) {
    // 保留簇标签生效，确保该行仍被有效标签覆盖时使用
  }
  for (let lineNumber = 1; lineNumber <= 6; lineNumber += 1) {
    if (lineNumber === options.skipOverrideLine) continue;
    const labelId =
      lineNumber === options.explicitUnclassifiedLine
        ? null
        : lineNumber <= 3
          ? foundA!.id
          : foundB!.id;
    const response = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber,
      labelId,
      note: '票 05 测试夹具：按行确认标签',
    });
    expect(response.status).toBe(200);
  }
  return { labelA: foundA!, labelB: foundB! };
}

/** 在标准夹具里建受保护对：A 锚点取行 1，B 锚点取与其不同簇的行 4。 */
export async function createStandardProtectedPair(
  run: RunDetail,
  labels: { labelA: LabelDefinition; labelB: LabelDefinition },
  anchors?: { a?: number; b?: number },
): Promise<{ pairId: string }> {
  const anchorA = anchors?.a ?? 1;
  const anchorB = anchors?.b ?? 4;
  const response = await actOnReview(run.id, {
    action: 'create-protected-pair',
    sides: [
      { labelId: labels.labelA.id, anchors: [anchorA] },
      { labelId: labels.labelB.id, anchors: [anchorB] },
    ],
    note: '票 05 测试夹具：不可合并',
  });
  expect(response.status).toBe(200);
  const pair = response.body.review?.protectedPairs.find(
    (candidate) => candidate.sides[0].labelId === labels.labelA.id,
  );
  expect(pair).toBeDefined();
  return { pairId: pair!.id };
}

export async function confirmMispredictionLabels(
  run: RunDetail,
): Promise<{ labelA: LabelDefinition; labelB: LabelDefinition }> {
  const first = await actOnReview(run.id, {
    action: 'create-label',
    clusterId: 0,
    label: labelA(),
  });
  expect(first.status).toBe(200);
  const second = await actOnReview(run.id, {
    action: 'create-label',
    clusterId: 1,
    label: labelB(),
  });
  expect(second.status).toBe(200);
  const labels = second.body.review?.labels ?? [];
  const foundA = labels.find((label) => label.name === '支付产品资料');
  const foundB = labels.find((label) => label.name === '支付项目开发');
  expect(foundA).toBeDefined();
  expect(foundB).toBeDefined();
  for (let lineNumber = 1; lineNumber <= 6; lineNumber += 1) {
    const response = await actOnReview(run.id, {
      action: 'override-row',
      lineNumber,
      labelId: lineNumber <= 3 ? foundA!.id : foundB!.id,
      note: '票 05 测试夹具：按行确认标签',
    });
    expect(response.status).toBe(200);
  }
  return { labelA: foundA!, labelB: foundB! };
}

export async function reviewOf(runId: string) {
  return getReview(runId);
}
