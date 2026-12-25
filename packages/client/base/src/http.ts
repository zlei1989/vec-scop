import type { ApiErrorResponse } from '@workbench/contracts';

export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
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
    try {
      const body = (await response.json()) as Partial<ApiErrorResponse>;
      if (typeof body?.error === 'string' && body.error.length > 0) message = body.error;
    } catch {
      /* 非 JSON 错误响应沿用默认文案 */
    }
    throw new HttpError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
