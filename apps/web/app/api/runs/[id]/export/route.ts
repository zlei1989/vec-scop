import { ExportSummaryResponseSchema } from '@workbench/contracts';
import { buildRunExport } from '@workbench/api';
import { route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 票 06：标注导出。
 *
 * - 默认：`200 application/x-ndjson` 附件，一行一条来源快照记录的 JSONL。
 * - `?summary=1`：`{ summary, preview }`（统计、标签计数、预览前 20 行），供导出页展示。
 *
 * 未完成聚类返回 409，运行不存在 404；来源记录自带 `__labeling` 顶层字段时 409（不覆盖原字段）。
 */
export const GET = route<RouteContext<{ id: string }>>(async (request, context) => {
  const { id } = await context.params;
  const url = new URL(request.url);
  const result = buildRunExport(id);
  const summary = url.searchParams.get('summary');
  if (summary === '1' || summary === 'true') {
    const body = ExportSummaryResponseSchema.parse({
      summary: result.summary,
      preview: result.preview,
    });
    return Response.json(body);
  }
  return new Response(result.jsonl, {
    status: 200,
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'content-disposition': `attachment; filename="${result.filename}"`,
      'cache-control': 'no-store',
      'x-labeling-export-records': String(result.summary.recordCount),
      'x-labeling-export-sha256': result.summary.jsonlSha256,
    },
  });
});
