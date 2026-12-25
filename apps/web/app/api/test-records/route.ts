import {
  TestHistoryFilterSchema,
  type TestRecordListResponse,
} from '@workbench/contracts';
import { listTestRecords } from '@workbench/api';
import { ServiceError } from '@workbench/api';
import { json, route } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 票 05：测试历史（默认时间倒序）。?filter=all|incorrect|uncertain|unjudged&predictorId=pred_… */
export const GET = route(async (request) => {
  const url = new URL(request.url);
  const parsedFilter = TestHistoryFilterSchema.safeParse(url.searchParams.get('filter') ?? 'all');
  if (!parsedFilter.success) {
    throw new ServiceError(
      'VALIDATION',
      'filter 参数不合法，可选值：all、incorrect、uncertain、unjudged。',
    );
  }
  const predictorId = url.searchParams.get('predictorId') ?? undefined;
  const body: TestRecordListResponse = {
    records: listTestRecords({
      filter: parsedFilter.data,
      ...(predictorId ? { predictorId } : {}),
    }),
  };
  return json(body);
});
