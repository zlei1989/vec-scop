import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  ML_MODEL_ID,
  MlEmbedRequestSchema,
  MlHdbscanRequestSchema,
  MlLoadModelRequestSchema,
  MlUmapRequestSchema,
  type MlEmbedRequest,
  type MlHdbscanRequest,
  type MlUmapRequest,
} from '@workbench/contracts';

/**
 * 测试用的本地计算服务替身：实现 services/ml 的 HTTP 协议，嵌入/UMAP/HDBSCAN 全部是确定性假计算。
 * 它只用于自动化测试；真实运行由 services/ml 的 FastAPI + 本地 Qwen 提供。
 */

export interface FakeMlOptions {
  dimension?: number;
  failEmbedCount?: number;
  failUmapCount?: number;
  failHdbscanCount?: number;
  delayUmapMs?: number;
  delayEmbedMs?: number;
  delayHdbscanMs?: number;
  /** 票 05 测试：按文本返回受控的已归一化向量；返回 undefined/null 时回落到默认哈希假嵌入。 */
  embedOverride?: (text: string) => number[] | null | undefined;
  /** 票 05 测试：指定模型权重指纹，用于验证「模型不一致时不预测」。 */
  weightsSha256?: string;
}

export interface FakeMlServer {
  url: string;
  options: Required<Pick<FakeMlOptions, 'dimension'>> & Omit<FakeMlOptions, 'dimension'>;
  calls: { health: number; load: number; embed: number; umap: number; hdbscan: number };
  embedRequests: MlEmbedRequest[];
  umapRequests: MlUmapRequest[];
  hdbscanRequests: MlHdbscanRequest[];
  resetCounts: () => void;
  close: () => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function hashText(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 0x9e3779b9;
}

function fakeEmbedding(text: string, dimension: number): number[] {
  let state = hashText(text);
  const raw: number[] = [];
  let sumSq = 0;
  for (let index = 0; index < dimension; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const value = state / 0xffffffff - 0.5;
    raw.push(value);
    sumSq += value * value;
  }
  const norm = Math.sqrt(sumSq) || 1;
  return raw.map((value) => value / norm);
}

function fakeUmap(vectors: number[][], request: MlUmapRequest) {
  const count = vectors.length;
  const effectiveNeighbors = Math.min(request.nNeighbors, Math.max(2, count - 1));
  const effectiveComponents = Math.min(request.nComponents, Math.max(1, count - 1));
  const coordinates = vectors.map((vector, row) => {
    const length = vector.length || 1;
    return Array.from({ length: effectiveComponents }, (_, column) => {
      const first = vector[column % length] ?? 0;
      const second = vector[(column + 1) % length] ?? 0;
      return first * (1 + column * 0.03) + second * 0.11 + Math.sin(row * 1.7 + column) * 0.002;
    });
  });
  return {
    coordinates,
    effective: {
      nNeighbors: effectiveNeighbors,
      nComponents: effectiveComponents,
      minDist: request.minDist,
      metric: request.metric,
      seed: request.seed,
      init: 'spectral' as const,
    },
    umapVersion: '0.6.1-fake',
    fallback: null,
  };
}

function fakeHdbscan(request: MlHdbscanRequest) {
  const coordinates = request.coordinates;
  const count = coordinates.length;
  const labels = new Array<number>(count).fill(-1);
  const probabilities = new Array<number>(count).fill(0.05);
  const minSize = request.minClusterSize;
  if (count >= minSize) {
    const scored = coordinates.map((row, index) => ({
      index,
      score: row.reduce((sum, value, column) => sum + value * (column + 1), 0),
    }));
    scored.sort((left, right) => left.score - right.score || left.index - right.index);
    const noiseCount = count >= 8 ? Math.max(1, Math.floor(count * 0.15)) : 0;
    const usable = scored.slice(0, count - noiseCount);
    const noise = scored.slice(count - noiseCount);
    const clusterCount = usable.length >= minSize * 2 ? 2 : usable.length >= minSize ? 1 : 0;
    if (clusterCount > 0) {
      const groupSize = Math.floor(usable.length / clusterCount);
      usable.forEach((item, rank) => {
        const cluster = Math.min(clusterCount - 1, Math.floor(rank / Math.max(1, groupSize)));
        labels[item.index] = cluster;
        const within = rank % Math.max(1, groupSize);
        probabilities[item.index] =
          clusterCount === 1
            ? Math.min(0.99, 0.55 + 0.44 * (within / Math.max(1, usable.length - 1)))
            : Math.min(0.99, 0.5 + 0.45 * (within / Math.max(1, groupSize - 1)));
      });
      noise.forEach((item, rank) => {
        labels[item.index] = -1;
        probabilities[item.index] = Math.min(0.5, 0.02 + 0.05 * rank);
      });
    }
  }
  const clusterCount = new Set(labels.filter((label) => label >= 0)).size;
  return {
    labels,
    probabilities,
    clusterCount,
    noiseCount: labels.filter((label) => label === -1).length,
    sklearnVersion: '1.10.0-fake',
  };
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString('utf8');
  return text.length > 0 ? (JSON.parse(text) as unknown) : {};
}

export async function startFakeMlServer(options: FakeMlOptions = {}): Promise<FakeMlServer> {
  const state = {
    options: { dimension: 4, ...options } as FakeMlServer['options'],
    calls: { health: 0, load: 0, embed: 0, umap: 0, hdbscan: 0 },
    embedRequests: [] as MlEmbedRequest[],
    umapRequests: [] as MlUmapRequest[],
    hdbscanRequests: [] as MlHdbscanRequest[],
    loadedDevice: null as string | null,
    loadedDtype: null as string | null,
    loadError: null as string | null,
  };
  const dimension = state.options.dimension;
  const libraries = {
    torch: '2.11.0-fake',
    sentenceTransformers: '6.3.0-fake',
    umap: '0.6.1-fake',
    scikitLearn: '1.10.0-fake',
    numpy: '2.0.0-fake',
  };
  const cuda = {
    available: true,
    deviceName: 'Fake Local GPU',
    totalMemoryBytes: 4 * 1024 ** 3,
    torchVersion: '2.11.0-fake',
  };
  const modelStatus = () => ({
    id: ML_MODEL_ID,
    path: 'fake://local/model',
    exists: true,
    localOnly: true as const,
    dimension,
    maxSeqLength: 2048,
    weightsSha256: state.options.weightsSha256 ?? 'f'.repeat(64),
    loaded: state.loadedDevice !== null,
    loadedDevice: state.loadedDevice,
    loadedDtype: state.loadedDtype,
    loadError: state.loadError,
  });
  const send = (response: ServerResponse, status: number, body: unknown) => {
    const text = JSON.stringify(body);
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(text),
    });
    response.end(text);
  };
  const sendError = (response: ServerResponse, status: number, code: string, message: string, hint?: string) =>
    send(response, status, { error: { code, message, hint: hint ?? null } });

  const server: Server = createServer((request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        if (request.method === 'GET' && url.pathname === '/health') {
          state.calls.health += 1;
          send(response, 200, {
            ok: true,
            service: 'labeling-ml',
            serviceVersion: 'test-1.0.0',
            protocolVersion: 1,
            model: modelStatus(),
            cuda,
            libraries,
            problems: [],
          });
          return;
        }
        if (request.method === 'POST' && url.pathname === '/model/load') {
          state.calls.load += 1;
          const parsed = MlLoadModelRequestSchema.parse(await readJsonBody(request));
          state.loadedDevice = parsed.device;
          state.loadedDtype = parsed.dtype;
          state.loadError = null;
          send(response, 200, { model: modelStatus(), cuda, libraries });
          return;
        }
        if (request.method === 'POST' && url.pathname === '/embed') {
          state.calls.embed += 1;
          const parsed = MlEmbedRequestSchema.parse(await readJsonBody(request));
          state.embedRequests.push(parsed);
          if (state.options.delayEmbedMs) await sleep(state.options.delayEmbedMs);
          if ((state.options.failEmbedCount ?? 0) > 0) {
            state.options.failEmbedCount = (state.options.failEmbedCount ?? 1) - 1;
            sendError(response, 503, 'OUT_OF_MEMORY', '测试替身：假装嵌入阶段失败。', '减少批量或字符上限后重试。');
            return;
          }
          if (parsed.device) state.loadedDevice = parsed.device;
          if (parsed.dtype) state.loadedDtype = parsed.dtype;
          const vectors = parsed.texts.map(
            (text) => state.options.embedOverride?.(text) ?? fakeEmbedding(text, dimension),
          );
          const tokenCounts = parsed.texts.map((text) => Math.min(2048, Math.max(1, text.length + 2)));
          send(response, 200, {
            vectors,
            dimension,
            count: vectors.length,
            tokenCounts,
            tokenTruncated: parsed.texts.map(() => false),
            model: modelStatus(),
          });
          return;
        }
        if (request.method === 'POST' && url.pathname === '/umap') {
          state.calls.umap += 1;
          const parsed = MlUmapRequestSchema.parse(await readJsonBody(request));
          state.umapRequests.push(parsed);
          if (state.options.delayUmapMs) await sleep(state.options.delayUmapMs);
          if ((state.options.failUmapCount ?? 0) > 0) {
            state.options.failUmapCount = (state.options.failUmapCount ?? 1) - 1;
            sendError(response, 503, 'COMPUTE_FAILED', '测试替身：假装 UMAP 失败。');
            return;
          }
          send(response, 200, fakeUmap(parsed.vectors, parsed));
          return;
        }
        if (request.method === 'POST' && url.pathname === '/hdbscan') {
          state.calls.hdbscan += 1;
          const parsed = MlHdbscanRequestSchema.parse(await readJsonBody(request));
          state.hdbscanRequests.push(parsed);
          if (state.options.delayHdbscanMs) await sleep(state.options.delayHdbscanMs);
          if ((state.options.failHdbscanCount ?? 0) > 0) {
            state.options.failHdbscanCount = (state.options.failHdbscanCount ?? 1) - 1;
            sendError(response, 503, 'COMPUTE_FAILED', '测试替身：假装 HDBSCAN 失败。', '调大 min_cluster_size 或更换参数后重试。');
            return;
          }
          send(response, 200, fakeHdbscan(parsed));
          return;
        }
        sendError(response, 404, 'NOT_FOUND', `测试替身不认识 ${request.method} ${url.pathname}`);
      } catch (error) {
        sendError(
          response,
          400,
          'INVALID_REQUEST',
          error instanceof Error ? error.message : String(error),
        );
      }
    })();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('fake ML server 未获得端口');
  return {
    url: `http://127.0.0.1:${address.port}`,
    options: state.options,
    calls: state.calls,
    embedRequests: state.embedRequests,
    umapRequests: state.umapRequests,
    hdbscanRequests: state.hdbscanRequests,
    resetCounts() {
      state.calls.health = 0;
      state.calls.load = 0;
      state.calls.embed = 0;
      state.calls.umap = 0;
      state.calls.hdbscan = 0;
    },
    close() {
      return new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
