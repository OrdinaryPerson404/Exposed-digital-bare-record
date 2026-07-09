'use strict';

/**
 * 多轮对话客户端。
 * - 直连模式（config.apiKey 已配置）：向 OpenAI 兼容端点 POST /chat/completions，
 *   携带完整 messages 数组，逐字流式返回。
 * - 代理模式（无 apiKey）：将多轮历史拍平成单条 prompt，复用 deepseek-client 的
 *   streamAnalyze 走 Cloudflare Worker 代理（代理仅支持单轮）。
 *
 * SSE 解析逻辑与 deepseek-client.js 保持一致（OpenAI `data:` 分块）。
 */

const cfg = require('./proxy-client-config');
const { streamAnalyze } = require('./deepseek-client');

/**
 * 将多轮消息拍平为单条 prompt，用于代理模式回退。
 * @param {Array<{role: string, content: string}>} messages
 * @returns {string}
 */
function buildPromptFromMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return '';
  return messages
    .map((m) => {
      const role = m.role === 'assistant' ? 'Assistant' : 'User';
      return role + ': ' + (m.content || '');
    })
    .join('\n');
}

/**
 * 生成一个简易 requestId（代理模式回退用，不参与直连）。
 * @returns {string}
 */
function makeRequestId() {
  return 'chat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/**
 * 流式多轮对话。
 * @param {Object} opts
 * @param {Array<{role: 'user'|'assistant'|'system', content: string}>} opts.messages
 * @param {AiConfig} [opts.config]
 * @param {(token: string) => void} [opts.onToken]
 * @param {() => void} [opts.onDone]
 * @param {(error: Error, extra?: Object) => void} [opts.onError]
 * @returns {{ abort: () => void }}
 */
function streamChat({ messages, config, onToken, onDone, onError }) {
  const onTok = typeof onToken === 'function' ? onToken : () => {};
  const onD = typeof onDone === 'function' ? onDone : () => {};
  const onErr = typeof onError === 'function' ? onError : () => {};

  const safeMessages = Array.isArray(messages) ? messages : [];
  const effectiveConfig = config && typeof config === 'object' ? config : {};

  // 直连模式：完整多轮对话。
  if (effectiveConfig.apiKey) {
    let settled = false;
    let activeReq = null;

    const fail = (err, extra) => {
      if (settled) return;
      settled = true;
      if (activeReq) {
        try { activeReq.destroy(); } catch (e) { /* already destroyed */ }
        activeReq = null;
      }
      onErr(err, extra || {});
    };
    const done = () => {
      if (settled) return;
      settled = true;
      if (activeReq) {
        try { activeReq.destroy(); } catch (e) { /* already destroyed */ }
        activeReq = null;
      }
      onD();
    };

    // OpenAI 兼容的 `data:` 分块解析。
    const processLine = (rawLine) => {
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
      } catch (e) {
        // skip malformed chunk
      }
    };

    const rawBase =
      (effectiveConfig.baseUrl && String(effectiveConfig.baseUrl).trim()) ||
      'https://api.deepseek.com';
    const base = rawBase.replace(/\/+$/, '');
    const fullUrl = base + '/chat/completions';

    let directUrl;
    try {
      directUrl = new URL(fullUrl);
    } catch (e) {
      fail(new Error('invalid_base_url'));
      return { abort() {} };
    }

    const directLib = directUrl.protocol === 'https:' ? require('https') : require('http');
    const directBody = JSON.stringify({
      model: effectiveConfig.model || 'deepseek-chat',
      messages: safeMessages.map((m) => ({ role: m.role, content: m.content })),
      stream: true,
    });

    const directReq = directLib.request(
      {
        protocol: directUrl.protocol,
        hostname: directUrl.hostname,
        port: directUrl.port || (directUrl.protocol === 'https:' ? 443 : 80),
        method: 'POST',
        path: directUrl.pathname + directUrl.search,
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + effectiveConfig.apiKey,
          Accept: 'text/event-stream',
          'Content-Length': Buffer.byteLength(directBody),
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
            let msg = 'direct_status_' + res.statusCode;
            try {
              const j = JSON.parse(errBody);
              if (j && j.error) {
                msg = typeof j.error === 'string' ? j.error : (j.error.message || msg);
              }
            } catch (e) { /* not JSON */ }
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

    directReq.on('error', (e) => fail(e));
    directReq.on('timeout', () => {
      directReq.destroy(new Error('request_timeout'));
    });

    activeReq = directReq;
    directReq.write(directBody);
    directReq.end();

    return { abort() { directReq.destroy(); } };
  }

  // 代理模式回退：拍平成单条 prompt，复用 streamAnalyze。
  const prompt = buildPromptFromMessages(safeMessages);
  if (!prompt) {
    onErr(new Error('CHAT_NO_MESSAGES'), {});
    return { abort() {} };
  }
  return streamAnalyze({
    prompt,
    requestId: makeRequestId(),
    config: effectiveConfig,
    onToken: onTok,
    onDone: onD,
    onError: onErr,
  });
}

module.exports = { streamChat, buildPromptFromMessages };
