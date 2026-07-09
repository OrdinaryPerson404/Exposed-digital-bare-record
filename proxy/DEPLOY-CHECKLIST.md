# 代理部署检查清单

## 部署前
- [ ] Cloudflare 账号已注册
- [ ] wrangler CLI 已安装（npm i -g wrangler）
- [ ] wrangler login 完成
- [ ] wrangler.toml 中的 name 改为你的 worker 名
- [ ] DeepSeek API Key 已获取（platform.deepseek.com）

## 设置密钥
- [ ] `wrangler secret put DEEPSEEK_API_KEY`（输入 Key）
- [ ] `wrangler secret put PROXY_TOKEN`（输入自定义防滥用 token）

## 部署
- [ ] `cd proxy && wrangler deploy`
- [ ] 记录部署后的 Worker URL（如 https://exposed-proxy.xxx.workers.dev）

## 部署后验证
- [ ] `curl -X POST https://<worker-url>/api/analyze -H "X-Proxy-Token: <token>" -H "Content-Type: application/json" -d '{"prompt":"test","requestId":"verify-1"}'` 返回 200 + SSE 流
- [ ] 不带 token 请求返回 401
- [ ] 连续 4 次请求，第 4 次返回 429（限流生效）
- [ ] 运行 `node proxy/stress-runner.js` 压测通过

## 客户端配置
- [ ] 在 `main/ai/proxy-client-config.js` 中更新 proxyUrl 为部署后的 URL
- [ ] 更新 proxyToken（与 Worker 的 PROXY_TOKEN 一致）
- [ ] 确认客户端代码中无 API Key
