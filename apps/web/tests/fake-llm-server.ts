import { createServer, type Server } from 'node:http';

/**
 * 测试用的 OpenAI 兼容聊天补全端点（只监听 127.0.0.1）。
 * 它在真实 HTTP 层验证服务端调用：请求路径、Authorization 头、请求体与响应解析。
 */

export interface FakeLlmResponse {
  status?: number;
  /** 直接给定 HTTP 响应体（对象会 JSON 序列化）。 */
  body?: unknown;
  /** 直接给定原始 HTTP 响应文本（优先于 body）。 */
  rawBody?: string;
  /** 聊天补全的 assistant content（快捷方式，取代 body）。 */
  content?: string | null;
  delayMs?: number;
}

export interface RecordedLlmRequest {
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  text: string;
}

export interface FakeLlmServer {
  url: string;
  requests: RecordedLlmRequest[];
  enqueue: (...responses: FakeLlmResponse[]) => void;
  close: () => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function completionBody(content: string) {
  return {
    id: 'chatcmpl-fake',
    object: 'chat.completion',
    created: 0,
    model: 'fake-llm',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content },
        finish_reason: 'stop',
      },
    ],
  };
}

export async function startFakeLlmServer(): Promise<FakeLlmServer> {
  const queue: FakeLlmResponse[] = [];
  const requests: RecordedLlmRequest[] = [];
  const server: Server = createServer((request, response) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const text = Buffer.concat(chunks).toString('utf8');
      let body: unknown = null;
      try {
        body = text.length > 0 ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      requests.push({
        method: request.method ?? '',
        path: new URL(request.url ?? '/', 'http://127.0.0.1').pathname,
        headers: request.headers,
        body,
        text,
      });

      if (request.method !== 'POST') {
        response.writeHead(405, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: 'method not allowed' }));
        return;
      }

      const spec = queue.shift() ?? {
        status: 500,
        body: { error: { message: 'fake-llm: no queued response' } },
      };
      if (spec.delayMs) await sleep(spec.delayMs);

      let raw: string;
      if (spec.rawBody !== undefined) raw = spec.rawBody;
      else if (spec.body !== undefined) raw = JSON.stringify(spec.body);
      else raw = JSON.stringify(completionBody(spec.content ?? ''));
      response.writeHead(spec.status ?? 200, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(raw),
      });
      response.end(raw);
    })();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('fake LLM server 未获得端口');
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    enqueue(...responses) {
      queue.push(...responses);
    },
    close() {
      return new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
