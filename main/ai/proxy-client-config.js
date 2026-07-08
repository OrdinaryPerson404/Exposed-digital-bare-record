'use strict';

module.exports = {
  proxyUrl:
    process.env.EXPOSED_PROXY_URL ||
    'https://exposed-proxy.example.workers.dev/api/analyze',
  proxyToken: process.env.EXPOSED_PROXY_TOKEN || 'public-demo-token',
  requestTimeoutMs: 60000,
};
