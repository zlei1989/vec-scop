import type { ApiErrorResponse } from '@vec-scope/contracts';

export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    /** 服务端 `error.context`（例如发布阻断 blockers），供页面显示可操作原因。 */
    public readonly context?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export async function httpJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let message = `请求失败（HTTP ${response.status}）`;
    let context: unknown;
    try {
      const body = (await response.json()) as Partial<ApiErrorResponse>;
      if (typeof body?.error === 'string' && body.error.length > 0) message = body.error;
      context = body?.context ?? undefined;
    } catch {
      /* 非 JSON 错误响应沿用默认文案 */
    }
    throw new HttpError(message, response.status, context);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
