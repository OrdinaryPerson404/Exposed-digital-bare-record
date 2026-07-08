'use strict';

const https = require('https');
const http = require('http');
const { URL } = require('url');

function parseArgs(argv) {
  const args = { count: 10 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--count' || a === '-n') {
      args.count = parseInt(argv[++i], 10) || 10;
    } else if (a === '--url') {
      args.url = argv[++i];
    } else if (a === '--token') {
      args.token = argv[++i];
    } else if (a === '--help' || a === '-h') {
      args.help = true;
    }
  }
  return args;
}

function printHelp() {
  console.log('用法: node proxy/stress-test.js [--count N] [--url URL] [--token TOKEN]');
  console.log('环境变量: EXPOSED_PROXY_URL, EXPOSED_PROXY_TOKEN');
}

const args = parseArgs(process.argv);
if (args.help) { printHelp(); process.exit(0); }

const proxyUrl = args.url || process.env.EXPOSED_PROXY_URL;
const proxyToken = args.token || process.env.EXPOSED_PROXY_TOKEN;

if (!proxyUrl || !proxyToken) {
  console.error('缺少参数。设置 EXPOSED_PROXY_URL 与 EXPOSED_PROXY_TOKEN，或传 --url / --token。');
  printHelp();
  process.exit(1);
}

let target;
try {
  target = new URL(proxyUrl);
} catch (e) {
  console.error('URL 解析失败:', e.message);
  process.exit(1);
}

const lib = target.protocol === 'https:' ? https : http;
const count = args.count;
const reqPath = target.pathname + (target.search || '');

function sendRequest(idx) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ prompt: '压测占位', requestId: 'stress-' + idx });
    const start = Date.now();
    let done = false;
    const req = lib.request(
      {
        method: 'POST',
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: reqPath,
        headers: {
          'Content-Type': 'application/json',
          'X-Proxy-Token': proxyToken,
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        if (done) return;
        done = true;
        const status = res.statusCode;
        // SSE 流可能很长；拿到状态码后立即断开，节省 DeepSeek 配额与压测时间
        res.destroy();
        resolve({ idx, status, ms: Date.now() - start });
      }
    );
    req.on('error', (err) => {
      if (done) return;
      done = true;
      resolve({ idx, status: 0, ms: Date.now() - start, error: err.message });
    });
    req.write(body);
    req.end();
  });
}

(async () => {
  console.log('目标:', proxyUrl);
  console.log('请求数:', count);
  console.log('----------------------------------------');

  const results = [];
  for (let i = 0; i < count; i++) {
    const r = await sendRequest(i);
    results.push(r);
    const tag = r.status === 200 ? 'OK  '
              : r.status === 429 ? 'LIMIT'
              : r.status === 0   ? 'ERR  '
              : 'HTTP' + r.status;
    console.log(`#${String(r.idx).padStart(2, '0')}  ${tag}  ${String(r.status).padStart(3)}  ${String(r.ms).padStart(6)}ms${r.error ? '  ' + r.error : ''}`);
  }

  let ok = 0, limited = 0, errors = 0;
  for (const r of results) {
    if (r.status === 200) ok++;
    else if (r.status === 429) limited++;
    else errors++;
  }

  console.log('----------------------------------------');
  console.log('成功 (200):   ', ok);
  console.log('被限流 (429): ', limited);
  console.log('错误:        ', errors);

  let pass = true;
  for (let i = 0; i < results.length; i++) {
    const expected = i < 3 ? 200 : 429;
    if (results[i].status !== expected) {
      pass = false;
      console.log(`验证失败 #${i}: 期望 ${expected}, 实际 ${results[i].status}`);
    }
  }
  console.log('----------------------------------------');
  if (pass) {
    console.log('验证通过: 前 3 个 200, 第 4 个起 429');
    process.exit(0);
  } else {
    console.log('验证失败: 限流未按预期生效');
    process.exit(1);
  }
})();
