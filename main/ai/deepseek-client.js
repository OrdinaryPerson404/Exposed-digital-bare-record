'use strict';

const cfg = require('./proxy-client-config');

function streamAnalyze({ prompt, requestId, onToken, onDone, onError }) {
  const onTok = typeof onToken === 'function' ? onToken : () => {};
  const onD = typeof onDone === 'function' ? onDone : () => {};
  const onErr = typeof onError === 'function' ? onError : () => {};

  let settled = false;
  function fail(err, extra) {
    if (settled) return;
    settled = true;
    onErr(err, extra || {});
  }
  function done() {
    if (settled) return;
    settled = true;
    onD();
  }

  let url;
  try {
    url = new URL(cfg.proxyUrl);
  } catch (e) {
    fail(new Error('invalid_proxy_url'));
    return { abort() {} };
  }

  const lib = url.protocol === 'https:' ? require('https') : require('http');
  const body = JSON.stringify({ prompt: prompt, requestId: requestId });

  const req = lib.request(
    {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      method: 'POST',
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        'X-Proxy-Token': cfg.proxyToken,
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
          let msg = 'proxy_status_' + res.statusCode;
          try {
            const j = JSON.parse(errBody);
            if (j && j.error) msg = j.error;
          } catch (e) {}
          fail(new Error(msg), { statusCode: res.statusCode, body: errBody });
        });
        return;
      }

      let buffer = '';
      res.setEncoding('utf8');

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
        } catch (e) {
          // skip malformed chunk
        }
      }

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

  req.write(body);
  req.end();

  return { abort() { req.destroy(); } };
}

module.exports = { streamAnalyze };
