'use strict';

const DEEPSEEK_URL = 'https://api.deepseek.com/v1/chat/completions';
const RATE_LIMIT_PER_MIN = 3;
const RATE_LIMIT_PER_DAY = 50;
const MAX_PROMPT_BYTES = 50000;

const minuteBuckets = new Map();
const dayBuckets = new Map();

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Proxy-Token',
  };
}

function jsonBody(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
  });
}

function logMeta(requestId, ip, responseCode) {
  console.log(JSON.stringify({
    requestId: requestId,
    ip: ip,
    timestamp: new Date().toISOString(),
    responseCode: responseCode,
  }));
}

function checkRateLimit(ip) {
  const now = nowSec();
  let mBucket = minuteBuckets.get(ip) || [];
  mBucket = mBucket.filter((ts) => now - ts < 60);
  if (mBucket.length >= RATE_LIMIT_PER_MIN) {
    return { ok: false, code: 429, reason: 'rate_limit_minute' };
  }
  const today = todayStr();
  let dBucket = dayBuckets.get(ip);
  if (!dBucket || dBucket.date !== today) {
    dBucket = { date: today, count: 0 };
  }
  if (dBucket.count >= RATE_LIMIT_PER_DAY) {
    return { ok: false, code: 429, reason: 'rate_limit_day' };
  }
  mBucket.push(now);
  minuteBuckets.set(ip, mBucket);
  dBucket.count += 1;
  dayBuckets.set(ip, dBucket);
  return { ok: true };
}

async function handleAnalyze(request) {
  const proxyToken = globalThis.PROXY_TOKEN;
  const deepseekKey = globalThis.DEEPSEEK_API_KEY;
  const token = request.headers.get('X-Proxy-Token');

  if (!proxyToken || token !== proxyToken) {
    return jsonBody({ error: 'unauthorized' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return jsonBody({ error: 'invalid_json' }, 400);
  }

  const prompt = body && body.prompt;
  const requestId =
    body && typeof body.requestId === 'string' ? body.requestId : 'unknown';
  if (typeof prompt !== 'string' || prompt.trim().length === 0) {
    return jsonBody({ error: 'invalid_prompt' }, 400);
  }
  if (prompt.length > MAX_PROMPT_BYTES) {
    return jsonBody({ error: 'prompt_too_large', maxBytes: MAX_PROMPT_BYTES }, 413);
  }

  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Real-IP') ||
    'unknown';

  const rl = checkRateLimit(ip);
  if (!rl.ok) {
    logMeta(requestId, ip, rl.code);
    return jsonBody({ error: rl.reason }, rl.code);
  }

  let upstream;
  try {
    upstream = await fetch(DEEPSEEK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + deepseekKey,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: prompt }],
        stream: true,
      }),
    });
  } catch (e) {
    logMeta(requestId, ip, 502);
    return jsonBody({ error: 'upstream_unreachable' }, 502);
  }

  if (!upstream.ok || !upstream.body) {
    logMeta(requestId, ip, upstream.status);
    return jsonBody({ error: 'upstream_error', status: upstream.status }, 502);
  }

  logMeta(requestId, ip, 200);

  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...corsHeaders(),
    },
  });
}

async function handleRequest(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders() });
  }
  const url = new URL(request.url);
  if (url.pathname === '/api/analyze' && request.method === 'POST') {
    return handleAnalyze(request);
  }
  return jsonBody({ error: 'not_found' }, 404);
}

addEventListener('fetch', (event) => {
  event.respondWith(handleRequest(event.request));
});
