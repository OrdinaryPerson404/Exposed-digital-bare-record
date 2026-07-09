'use strict';

/**
 * 视觉（多模态）AI 客户端。
 *
 * 与 deepseek-client.js 的关键差异：
 *  - 使用图像 AI 配置（getEffectiveAiConfig().image），而非文本 AI 配置。
 *  - 仅支持直连模式（用户在设置中配置 apiKey）。代理 Worker 只转发文本
 *    prompt，无法承载图片，因此未配置 apiKey 时直接返回错误。
 *  - 请求体采用 OpenAI 多模态 messages.content 数组格式（text + image_url）。
 *
 * SSE 解析逻辑与 deepseek-client.js 一致：从 `data:` 行中提取
 * `choices[0].delta.content`。
 */

const cfg = require('./proxy-client-config');
const { getEffectiveAiConfig } = require('../settings-store');

/**
 * 启动一次视觉分析流。
 *
 * @param {Object} params
 * @param {string} params.imageBase64  不含 data: 前缀的纯 base64 字符串
 * @param {string} params.mimeType     如 'image/png' / 'image/jpeg' / 'image/webp'
 * @param {string} params.prompt       文本提示词
 * @param {(token: string) => void} [params.onToken]
 * @param {() => void} [params.onDone]
 * @param {(error: Error, extra?: Object) => void} [params.onError]
 * @returns {{ abort: () => void }}
 */
function streamVision({ imageBase64, mimeType, prompt, onToken, onDone, onError }) {
  const onTok = typeof onToken === 'function' ? onToken : () => {};
  const onD = typeof onDone === 'function' ? onDone : () => {};
  const onErr = typeof onError === 'function' ? onError : () => {};

  let settled = false;
  let activeReq = null;

  function fail(err, extra) {
    if (settled) return;
    settled = true;
    if (activeReq) {
      try { activeReq.destroy(); } catch (_e) { /* already destroyed */ }
      activeReq = null;
    }
    onErr(err instanceof Error ? err : new Error(String(err)), extra || {});
  }

  function done() {
    if (settled) return;
    settled = true;
    if (activeReq) {
      try { activeReq.destroy(); } catch (_e) { /* already destroyed */ }
      activeReq = null;
    }
    onD();
  }

  // 校验入参——缺少图片数据或 mime 时给出明确错误而非发往网络层。
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    fail(new Error('VISION_NO_IMAGE'));
    return { abort() {} };
  }
  if (!mimeType || typeof mimeType !== 'string') {
    fail(new Error('VISION_NO_MIME'));
    return { abort() {} };
  }

  // 取图像 AI 配置（image 字段为空时 settings-store 会回退到 ai 配置）。
  const { image: config } = getEffectiveAiConfig();

  if (!config || !config.apiKey) {
    // 代理模式不支持图片：代理 Worker 只转发文本 prompt，无法承载图像。
    fail(new Error('VISION_NOT_CONFIGURED'), { reason: 'no_api_key' });
    return { abort() {} };
  }

  // OpenAI-compatible SSE 行解析：提取 choices[0].delta.content。
  function processLine(rawLine) {
    const line = rawLine.replace(/\r$/, '');
    if (line.indexOf('data:') !== 0) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const obj = JSON.parse(payload);
      const choices = obj && obj.choices;
      const delta = choices && choices[0] && choices[0].delta;
      const content = delta && delta.content;
      if (typeof content === 'string' && content.length > 0) {
        onTok(content);
      }
    } catch (_e) {
      // skip malformed chunk
    }
  }

  const rawBase = (config.baseUrl && String(config.baseUrl).trim()) || 'https://api.deepseek.com';
  const base = rawBase.replace(/\/+$/, '');
  const fullUrl = base + '/chat/completions';

  let url;
  try {
    url = new URL(fullUrl);
  } catch (_e) {
    fail(new Error('VISION_INVALID_BASE_URL'));
    return { abort() {} };
  }

  const lib = url.protocol === 'https:' ? require('https') : require('http');

  const body = JSON.stringify({
    model: config.model || 'deepseek-chat',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: { url: 'data:' + mimeType + ';base64,' + imageBase64 },
          },
        ],
      },
    ],
    stream: true,
  });

  const req = lib.request(
    {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      method: 'POST',
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + config.apiKey,
        Accept: 'text/event-stream',
        'Content-Length': Buffer.byteLength(body),
      },
      timeout: cfg.requestTimeoutMs || 60000,
    },
    (res) => {
      if (res.statusCode !== 200) {
        let errBody = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          errBody += c;
        });
        res.on('end', () => {
          let msg = 'vision_status_' + res.statusCode;
          try {
            const j = JSON.parse(errBody);
            if (j && j.error) {
              msg = typeof j.error === 'string' ? j.error : (j.error.message || msg);
            }
          } catch (_e) { /* not JSON */ }
          fail(new Error(msg), { statusCode: res.statusCode, body: errBody });
        });
        return;
      }

      let buffer = '';
      res.setEncoding('utf8');

      res.on('data', (chunk) => {
        buffer += chunk;
        let nl;
        while ((nl = buffer.indexOf('\n')) !== -1) {
          const rawLine = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          processLine(rawLine);
        }
      });

      res.on('end', () => {
        if (buffer.length > 0) processLine(buffer);
        done();
      });

      res.on('error', (e) => fail(e));
    }
  );

  req.on('error', (e) => fail(e));
  req.on('timeout', () => {
    req.destroy(new Error('request_timeout'));
  });

  activeReq = req;
  req.write(body);
  req.end();

  return { abort() { req.destroy(); } };
}

module.exports = { streamVision };
