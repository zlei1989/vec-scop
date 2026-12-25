import { RunPreflightReportSchema, RunPreflightRequestSchema } from '@workbench/contracts';
import { preflightRun } from '@workbench/api';
import { json, readSchema, route } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 按所选视角字段检查有效记录：缺字段 / 空视角文本 / 截断 / 记录级发现，不启动运行。 */
export const POST = route(async (request) => {
  const input = await readSchema(request, RunPreflightRequestSchema);
  return json(RunPreflightReportSchema.parse(preflightRun(input)));
});
