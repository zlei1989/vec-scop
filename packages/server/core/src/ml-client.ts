import {
  MlEmbedResponseSchema,
  MlErrorBodySchema,
  MlHdbscanResponseSchema,
  MlHealthSchema,
  MlLoadModelResponseSchema,
  MlUmapResponseSchema,
  type MlEmbedRequest,
  type MlEmbedResponse,
  type MlHdbscanRequest,
  type MlHdbscanResponse,
  type MlHealth,
  type MlLoadModelRequest,
  type MlLoadModelResponse,
  type MlUmapRequest,
  type MlUmapResponse,
} from '@workbench/contracts';
import type { z } from 'zod';

/**
 * Next 服务端访问本地 Python 计算服务的唯一客户端。
 * 浏览器永远不直接访问这个服务；大数组只在 Node 与 Python 之间、以及本地磁盘上流动。
 */

export class MlClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint: string | null = null,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'MlClientError';
  }
}

export function formatMlError(error: unknown): string {
  if (error instanceof MlClientError) {
    return error.hint ? `${error.message}\n${error.hint}` : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export function getMlBaseUrl(): string {
  const configured = process.env.LABELING_ML_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const port = process.env.LABELING_ML_PORT?.trim() || '8765';
  return `http://127.0.0.1:${port}`;
}

export const ML_HEALTH_TIMEOUT_MS = 8_000;
export const ML_LOAD_TIMEOUT_MS = 240_000;
export const ML_EMBED_TIMEOUT_MS = 1_800_000;
export const ML_UMAP_TIMEOUT_MS = 1_800_000;
export const ML_HDBSCAN_TIMEOUT_MS = 300_000;

async function mlRequest<T>(
  path: string,
  init: RequestInit | undefined,
  schema: z.ZodType<T>,
  timeoutMs: number,
): Promise<T> {
  const base = getMlBaseUrl();
  const url = `${base}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new MlClientError(
        'TIMEOUT',
        `本地计算服务在 ${Math.round(timeoutMs / 1000)} 秒内没有响应（${url}）。`,
        '请确认服务未卡住；必要时停止并重新运行 pnpm dev:ml，再重试失败阶段。',
      );
    }
    const cause = (error as { cause?: { code?: string; message?: string } } | null)?.cause;
    const detail = cause?.code ?? cause?.message ?? (error instanceof Error ? error.message : String(error));
    throw new MlClientError(
      'UNREACHABLE',
      `无法连接本地计算服务（${base}）：${detail}。`,
      '请在仓库根目录运行 pnpm dev:ml（或 pnpm dev 同时启动网页与计算服务），或检查 LABELING_ML_URL 是否指向正在运行的本地服务。',
    );
  }
  let text = '';
  try {
    text = await response.text();
  } catch (error) {
    throw new MlClientError(
      'UNREACHABLE',
      `读取本地计算服务响应失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let body: unknown = null;
  try {
    body = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    /* 非 JSON 响应在下面统一处理 */
  }
  if (!response.ok) {
    const parsedError = MlErrorBodySchema.safeParse(body);
    if (parsedError.success) {
      throw new MlClientError(
        parsedError.data.error.code,
        parsedError.data.error.message,
        parsedError.data.error.hint ?? null,
        response.status,
      );
    }
    throw new MlClientError(
      'HTTP_ERROR',
      `本地计算服务返回 HTTP ${response.status}：${text.slice(0, 300) || response.statusText}`,
      null,
      response.status,
    );
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue && issue.path.length > 0 ? issue.path.join('.') : '(root)';
    throw new MlClientError(
      'PROTOCOL_MISMATCH',
      `本地计算服务响应不符合协议（${path}，${where}：${issue?.message ?? '格式错误'}）。`,
      '请确认 Next 应用与 services/ml 计算服务的版本一致后重启服务。',
      response.status,
    );
  }
  return parsed.data;
}

export function mlHealth(timeoutMs = ML_HEALTH_TIMEOUT_MS): Promise<MlHealth> {
  return mlRequest('/health', { method: 'GET' }, MlHealthSchema, timeoutMs);
}

export function mlLoadModel(
  input: MlLoadModelRequest,
  timeoutMs = ML_LOAD_TIMEOUT_MS,
): Promise<MlLoadModelResponse> {
  return mlRequest(
    '/model/load',
    { method: 'POST', body: JSON.stringify(input) },
    MlLoadModelResponseSchema,
    timeoutMs,
  );
}

export function mlEmbed(input: MlEmbedRequest, timeoutMs = ML_EMBED_TIMEOUT_MS): Promise<MlEmbedResponse> {
  return mlRequest(
    '/embed',
    { method: 'POST', body: JSON.stringify(input) },
    MlEmbedResponseSchema,
    timeoutMs,
  );
}

export function mlUmap(input: MlUmapRequest, timeoutMs = ML_UMAP_TIMEOUT_MS): Promise<MlUmapResponse> {
  return mlRequest(
    '/umap',
    { method: 'POST', body: JSON.stringify(input) },
    MlUmapResponseSchema,
    timeoutMs,
  );
}

export function mlHdbscan(
  input: MlHdbscanRequest,
  timeoutMs = ML_HDBSCAN_TIMEOUT_MS,
): Promise<MlHdbscanResponse> {
  return mlRequest(
    '/hdbscan',
    { method: 'POST', body: JSON.stringify(input) },
    MlHdbscanResponseSchema,
    timeoutMs,
  );
}
