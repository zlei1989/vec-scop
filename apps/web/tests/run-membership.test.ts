import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildRunExport,
  createRun,
  getRunDetail,
  importSnapshot,
  preflightRun,
  waitForRunToFinish,
} from '@vec-scope/api';
import type { RunDetail, RunPreflightReport, RunResponse } from '@vec-scope/contracts';
import { POST as preflightRoute } from '../app/api/runs/preflight/route';
import { startFakeMlServer, type FakeMlServer } from './fake-ml-server';
import { isolateDataDir, jsonRequest, readJson } from './helpers';
import { defaultRunRequest, defaultViews, sampleJsonl } from './run-fixtures';

let env: ReturnType<typeof isolateDataDir>;
let ml: FakeMlServer;
let previousMlUrl: string | undefined;

function flaggedJsonl(): string {
  const rows = sampleJsonl(24)
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, string>);
  rows[2]!.title = '   ';
  rows[4]!.content = '甲'.repeat(2100);
  rows[6] = { id: '', title: '', content: '' };
  return rows.map((row) => JSON.stringify(row)).join('\n');
}

function flaggedSnapshot() {
  return importSnapshot({
    text: flaggedJsonl(),
    filename: 'flagged-fixture.jsonl',
    sourceKind: 'upload',
    businessIdField: 'id',
  });
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(async () => {
  env = isolateDataDir();
  previousMlUrl = process.env.LABELING_ML_URL;
  ml = await startFakeMlServer();
  process.env.LABELING_ML_URL = ml.url;
});

afterEach(async () => {
  await ml.close();
  if (previousMlUrl === undefined) delete process.env.LABELING_ML_URL;
  else process.env.LABELING_ML_URL = previousMlUrl;
  env.restore();
});

describe('导入报告、运行预检与显式成员选择', () => {
  it('导入对有效对象报告全空/超长文本，不把它们判为无效行，也不自动排除', () => {
    const snapshot = flaggedSnapshot();
    expect(snapshot.stats).toMatchObject({
      validRecords: 24,
      invalidLines: 0,
      emptyRecordCount: 1,
      overlongRecordCount: 1,
      flaggedRecordCount: 2,
    });
    expect(snapshot.validation.recordFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lineNumber: 5, kind: 'overlong-text', field: 'content' }),
        expect.objectContaining({ lineNumber: 7, kind: 'empty-record', field: null }),
      ]),
    );
    expect(snapshot.records).toHaveLength(24);
    expect(snapshot.validation.invalidLines).toEqual([]);
  });

  it('运行前检查按所选视角给出缺字段、空文本和截断的具体行号，并汇总 flagged 行', async () => {
    const snapshot = flaggedSnapshot();
    const input = {
      snapshotId: snapshot.id,
      views: defaultViews(),
      maxCharsPerView: 500,
    };
    const report = preflightRun(input);
    expect(report.flaggedLineNumbers).toEqual([3, 5, 7]);
    expect(report.snapshotFindings.map((finding) => [finding.lineNumber, finding.kind])).toEqual([
      [5, 'overlong-text'],
      [7, 'empty-record'],
    ]);
    const content = report.views.find((view) => view.index === 0)!;
    expect(content.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lineNumber: 5, kind: 'char-truncated', rawLength: 2100, maxCharsPerView: 500 }),
        expect.objectContaining({ lineNumber: 7, kind: 'empty-view-text' }),
        expect.objectContaining({ lineNumber: 7, kind: 'missing-field', field: 'content' }),
      ]),
    );
    const title = report.views.find((view) => view.index === 1)!;
    expect(title.missingByField).toEqual([
      expect.objectContaining({ field: 'title', missingCount: 2, lineNumbers: [3, 7] }),
    ]);
    expect(title.truncatedCount).toBe(0);
    expect(content.truncatedCount).toBe(1);
    expect(report.includedLineNumbers).toHaveLength(24);

    // 同样的报告通过 HTTP 路由可用，且不创建运行或写入复核状态。
    const response = await preflightRoute(
      jsonRequest('http://localhost/api/runs/preflight', input),
    );
    expect(response.status).toBe(200);
    const httpReport = await readJson<RunPreflightReport>(response);
    expect(httpReport.flaggedLineNumbers).toEqual(report.flaggedLineNumbers);
    expect(httpReport.views[0]?.findings).toEqual(content.findings);
  });

  it('有 flagged 行时必须显式提交 membership；包含全部或排除指定行都会被持久化并实际生效', async () => {
    const snapshot = flaggedSnapshot();
    const base = defaultRunRequest(snapshot.id);
    await expect(createRun(base)).rejects.toThrow(/membership/);

    // 明确传空排除列表：全部有效行（包括 flagged）参与，不是静默丢弃。
    const includeAll = await createRun({
      ...base,
      membership: { excludedLineNumbers: [] },
    });
    const included = await waitForRunToFinish(includeAll.id, { timeoutMs: 15_000 });
    expect(included.status).toBe('completed');
    expect(included.config.membership).toEqual({ excludedLineNumbers: [] });
    expect(included.stats.recordCount).toBe(24);
    expect(included.points.map((point) => point.lineNumber)).toEqual(
      Array.from({ length: 24 }, (_, index) => index + 1),
    );
    // 实际运行返回逐行截断标记，而不是只有 aggregate count。
    expect(included.truncation).toMatchObject({ evaluatedRowCount: 24, truncatedRowCount: 1 });
    expect(included.truncation.rows).toHaveLength(1);
    expect(included.truncation.rows[0]).toMatchObject({
      lineNumber: 5,
      charTruncated: true,
      tokenTruncated: false,
    });
    const contentView = included.truncation.rows[0]!.views.find((view) => view.viewId === 'view_1');
    expect(contentView).toMatchObject({ viewName: '内容视角', charTruncated: true });
    expect(included.truncation.rows[0]!.views.find((view) => view.viewId === 'view_2')).toMatchObject({
      charTruncated: false,
      tokenTruncated: false,
    });

    // 显式排除 3 条带发现的行：缓存键、聚类制品、统计与导出都只让 21 条参与。
    const excludedLines = [3, 5, 7];
    const excludeFlagged = await createRun({
      ...base,
      membership: { excludedLineNumbers: excludedLines },
    });
    const excluded = await waitForRunToFinish(excludeFlagged.id, { timeoutMs: 15_000 });
    expect(excluded.status).toBe('completed');
    expect(excluded.config.membership).toEqual({ excludedLineNumbers: excludedLines });
    expect(excluded.stats.recordCount).toBe(21);
    expect(excluded.points).toHaveLength(21);
    expect(excluded.points.map((point) => point.lineNumber)).not.toEqual(
      expect.arrayContaining(excludedLines),
    );
    expect(excluded.truncation.rows).toEqual([]);
    expect(excluded.stats.recordCount).not.toBe(included.stats.recordCount);

    // 导出仍逐行对应原始 24 条来源记录；明确排除的行是 inRun=false 的未标注行。
    const report = buildRunExport(excluded.id);
    expect(report.summary.recordCount).toBe(24);
    expect(report.summary.inRunCount).toBe(21);
    const exported = report.jsonl
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { __labeling: { sourceLineNumber: number; inRun: boolean; labelStatus: string } });
    expect(exported).toHaveLength(24);
    for (const lineNumber of excludedLines) {
      const row = exported.find((item) => item.__labeling.sourceLineNumber === lineNumber)!;
      expect(row.__labeling).toMatchObject({ inRun: false, labelStatus: 'unlabeled' });
    }
    expect(
      exported.find((item) => item.__labeling.sourceLineNumber === 1)?.__labeling.inRun,
    ).toBe(true);

    // 不能排除不存在的/无效的来源行号。
    await expect(
      createRun({ ...base, membership: { excludedLineNumbers: [99999] } }),
    ).rejects.toThrow(/不属于该快照有效记录/);
  });
});
