# Exposed Proxy (Cloudflare Worker)

路径 B 深度 AI 分析的后端代理。客户端不持有 DeepSeek API Key，所有请求经此 Worker 转发并以 SSE 流式返回。

## 端点

`POST /api/analyze`

- 请求头：`X-Proxy-Token: <PROXY_TOKEN>`、`Content-Type: application/json`
- 请求体：`{ "prompt": string, "requestId": string }`
- 响应：`text/event-stream`（透传 DeepSeek 的 SSE 流）

## 鉴权

`X-Proxy-Token` 仅用于防滥用（非密钥），其值必须等于环境变量 `PROXY_TOKEN`。

## 限流

- 单 IP 每分钟 3 次
- 单 IP 每日 50 次
- 超限返回 HTTP 429

> 当前限流为进程内 Map 实现（按 isolate 生效，非全局）。生产环境应改用 Cloudflare KV 或 Durable Objects 以获得全局准确性。`wrangler.toml` 中已预留 KV 绑定注释。

## 日志

仅记录元数据：`{ requestId, ip, timestamp, responseCode }`，**绝不记录 prompt body**。

## 部署

1. 安装 Wrangler（如未安装）：

   ```bash
   npm install -g wrangler
   wrangler login
   ```

2. 设置密钥（交互式输入，不会写入文件）：

   ```bash
   cd proxy
   wrangler secret put DEEPSEEK_API_KEY   # 粘贴你的 DeepSeek API Key
   wrangler secret put PROXY_TOKEN        # 自定义一个防滥用 token
   ```

3. 部署：

   ```bash
   wrangler deploy
   ```

   部署完成后会输出 Worker URL，形如 `https://exposed-proxy.<account>.workers.dev`。

4. 在 Exposed 客户端配置（`main/ai/proxy-client-config.js`）中填入：

   - `proxyUrl`：`https://exposed-proxy.<account>.workers.dev/api/analyze`
   - `proxyToken`：上一步设置的 `PROXY_TOKEN` 值

   也可通过环境变量覆盖：

   ```bash
   set EXPOSED_PROXY_URL=https://exposed-proxy.<account>.workers.dev/api/analyze
   set EXPOSED_PROXY_TOKEN=<你的 PROXY_TOKEN>
   ```

## 本地调试

```bash
cd proxy
wrangler dev
```

本地开发时可用 `wrangler secret put` 或在 `.dev.vars` 文件中临时存放 `DEEPSEEK_API_KEY` 与 `PROXY_TOKEN`（`.dev.vars` 切勿提交）。
