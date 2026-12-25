#!/usr/bin/env node
/**
 * 票 06 验收用：一个仅监听 127.0.0.1 的确定性 OpenAI 兼容聊天补全端点（mock LLM）。
 *
 * 它只用于「大模型命名」这一可替换的外部服务：通过 /settings 页面把 Base URL 指向
 * http://127.0.0.1:8790/v1，模型名任意（如 acceptance-mock）。产品代码不会知道它的存在，
 * 也不会写死任何标签名 —— 建议内容完全根据请求里的样本 text 选择：
 *   多数样本是「开发排期 / 接口联调 / 里程碑 / 测试验收 / 上线实施」→ 建议 支付项目开发
 *   多数样本是「费率 / 开通 / 使用步骤 / 适用场景 / 功能」→ 建议 支付产品资料
 * 两者都出现时返回 possibleMixed=true（让复核者决定是否拆分，而不是硬猜）。
 *
 * 该端点不会把输入发送到网络，也不保存样本原文；只打印一行请求摘要。
 *
 * 启动：
 *   node scripts/acceptance-llm-mock.mjs --port 8790
 */

import { createServer } from 'node:http';

const args = process.argv.slice(2);
const portArgIndex = args.indexOf('--port');
const port = Number(
  (portArgIndex >= 0 ? args[portArgIndex + 1] : undefined) ??
    process.env.ACCEPTANCE_LLM_PORT ??
    '8790',
);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('[mock-llm] --port 必须是 1..65535 的整数');
  process.exit(1);
}

const PRODUCT_NAME = '支付产品资料';
const PROJECT_NAME = '支付项目开发';

const PROJECT_HINTS = ['开发排期', '接口联调', '里程碑', '测试验收', '上线实施', '需求分析'];
const PRODUCT_HINTS = ['费率', '开通', '使用步骤', '适用场景', '产品资料', '使用指引', '使用手册'];

/** 从聊天补全 user 内容里取出 `{ "samples": [...] }` 对象（不解析外层说明文字）。 */
function extractSamples(content) {
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(content.slice(start, end + 1));
    return Array.isArray(parsed?.samples) ? parsed.samples : null;
  } catch {
    return null;
  }
}

function countHits(samples, hints) {
  let hits = 0;
  for (const sample of samples) {
    const text = typeof sample?.text === 'string' ? sample.text : '';
    if (hints.some((hint) => text.includes(hint))) hits += 1;
  }
  return hits;
}

function buildSuggestion(samples) {
  const projectHits = countHits(samples, PROJECT_HINTS);
  const productHits = countHits(samples, PRODUCT_HINTS);
  const basedOnSamples = samples.slice(0, 5).map((sample) => sample.sampleNo);
  const mixed = projectHits > 0 && productHits > 0;
  if (projectHits > productHits) {
    return {
      suggestion: {
        name: PROJECT_NAME,
        definition: '支付项目开发类文档：需求分析、接口联调、开发排期、里程碑、测试验收与上线实施。',
        includeWhen: ['需求分析与接口联调', '开发排期、里程碑、测试验收与上线实施'],
        excludeWhen: ['支付产品功能介绍、费率、适用场景与开通使用说明'],
        confidence: mixed ? 'low' : 'high',
        possibleMixed: mixed,
        basedOnSamples,
      },
      projectHits,
      productHits,
      mixed,
    };
  }
  return {
    suggestion: {
      name: PRODUCT_NAME,
      definition: '支付产品资料：功能介绍、费率、适用场景、开通流程与使用指引。',
      includeWhen: ['支付产品的功能、费率与适用场景', '开通与使用步骤'],
      excludeWhen: ['项目开发排期、接口联调、里程碑与上线实施'],
      confidence: mixed ? 'low' : 'high',
      possibleMixed: mixed,
      basedOnSamples,
    },
    projectHits,
    productHits,
    mixed,
  };
}

function completionEnvelope(model, suggestion) {
  return {
    id: `chatcmpl-acceptance-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: model || 'acceptance-mock-llm',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: JSON.stringify(suggestion) },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString('utf8');
  return text.length > 0 ? JSON.parse(text) : {};
}

const server = createServer((request, response) => {
  void (async () => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (request.method === 'GET' && url.pathname === '/health') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ ok: true, service: 'acceptance-llm-mock', port }));
        return;
      }
      if (request.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) {
        response.writeHead(404, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: { message: 'not found (mock only implements /v1/chat/completions)' } }));
        return;
      }
      const body = await readJson(request);
      const messages = Array.isArray(body?.messages) ? body.messages : [];
      const userMessage = [...messages].reverse().find((message) => message?.role === 'user');
      const samples = extractSamples(typeof userMessage?.content === 'string' ? userMessage.content : '');
      if (!samples || samples.length === 0) {
        response.writeHead(400, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: { message: 'mock 没在 user 消息里找到 samples' } }));
        return;
      }
      const { suggestion, projectHits, productHits, mixed } = buildSuggestion(samples);
      console.log(
        `[mock-llm] ${new Date().toISOString()} samples=${samples.length} projectHits=${projectHits} productHits=${productHits} → ${suggestion.name}${mixed ? ' (possibleMixed)' : ''}`,
      );
      const raw = JSON.stringify(completionEnvelope(body.model, suggestion));
      response.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(raw),
      });
      response.end(raw);
    } catch (error) {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: error instanceof Error ? error.message : String(error) } }));
    }
  })();
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[mock-llm] OpenAI 兼容验收端点已启动：http://127.0.0.1:${port}/v1 （仅本机回环）`);
});
