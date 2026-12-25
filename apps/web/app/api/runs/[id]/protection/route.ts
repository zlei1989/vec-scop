import type { ProtectionResponse } from '@workbench/contracts';
import { getProtectionReport } from '@workbench/api';
import { json, route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 票 04：当前运行的保护对、锚点与共享硬冲突检查结果（05 发布前校验的同一份数据）。 */
export const GET = route<RouteContext<{ id: string }>>(async (_request, context) => {
  const { id } = await context.params;
  const body: ProtectionResponse = { protection: getProtectionReport(id) };
  return json(body);
});
