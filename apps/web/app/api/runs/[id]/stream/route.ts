import type { RunDetail, RunStreamPayload } from '@vec-scope/contracts';
import { getRunDetail } from '@vec-scope/api';
import { route, type RouteContext } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const encoder = new TextEncoder();
const POLL_INTERVAL_MS = 250;
const HEARTBEAT_INTERVAL_MS = 15_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function runEvent(run: RunDetail): Uint8Array {
  const payload: RunStreamPayload = { run };
  return encoder.encode(`event: run\ndata: ${JSON.stringify(payload)}\n\n`);
}

/**
 * SSE 运行状态流：`event: run`，`data: { run: RunDetail }`。
 * 每次 revision 变化推送一次（阶段进度、失败原因、重试后的状态），每 15 秒发送注释心跳。
 * 浏览器通过同源 fetch（EventSource）订阅，浏览器仍然只访问 Next 路由。
 */
export const GET = route<RouteContext<{ id: string }>>(async (request, context) => {
  const { id } = await context.params;
  getRunDetail(id); // 运行不存在时先抛出 404，不建立流
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let lastRevision = -1;
      let lastHeartbeat = Date.now();
      const abort = () => {
        closed = true;
      };
      request.signal?.addEventListener('abort', abort);
      void (async () => {
        try {
          controller.enqueue(encoder.encode('retry: 1000\n\n'));
          while (!closed) {
            let run: RunDetail;
            try {
              run = getRunDetail(id);
            } catch {
              break;
            }
            if (run.revision !== lastRevision) {
              lastRevision = run.revision;
              controller.enqueue(runEvent(run));
            }
            if (Date.now() - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
              lastHeartbeat = Date.now();
              controller.enqueue(encoder.encode(': heartbeat\n\n'));
            }
            await sleep(POLL_INTERVAL_MS);
          }
        } catch {
          /* 客户端断开或流被取消 */
        } finally {
          request.signal?.removeEventListener('abort', abort);
          try {
            controller.close();
          } catch {
            /* 已关闭 */
          }
        }
      })();
    },
    cancel() {
      closed = true;
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
});
