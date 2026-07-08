# Exposed 部署指引

本文档整合 Exposed 的完整部署流程：客户端构建、后端代理部署、客户端配置、macOS 无签名运行、演示现场网络故障预案。

---

## 1. 客户端构建

### 环境要求

- Node.js 18+
- npm
- 联网环境（首次安装需拉取 electron 二进制与平台打包工具）

### 安装依赖

```bash
npm install
```

### 三平台打包命令

使用 electron-builder 打包，产物输出到 `dist/` 目录。`package.json` 中已配置三平台 target（Win nsis / macOS dmg / Linux AppImage）。

```bash
# Windows（产出 dist/Exposed Setup x.x.x.exe）
npm run build -- --win

# macOS（产出 dist/Exposed-x.x.x.dmg）
npm run build -- --mac

# Linux（产出 dist/Exposed-x.x.x.AppImage）
npm run build -- --linux

# 当前平台（自动判断）
npm run build
```

> 跨平台打包注意：在 Windows 上打包 macOS / Linux 发行版可能因工具链缺失失败，建议在目标平台原生环境打包，或使用 CI（GitHub Actions 矩阵）。

### 产物路径

| 平台 | 产物 | 路径 |
|------|------|------|
| Windows | NSIS 安装包 | `dist/Exposed Setup <version>.exe` |
| macOS | DMG 镜像 | `dist/Exposed-<version>.dmg` |
| Linux | AppImage | `dist/Exposed-<version>.AppImage` |

打包配置（`appId: com.exposed.app`，`productName: Exposed`）见 `package.json` 的 `build` 字段。打包入文件清单：`main/**`、`renderer/**`、`shared/**`、`package.json`。

### 验证产物

构建完成后，在目标平台双击安装包 / 镜像运行，确认能进入隐私声明 → 启动画面 → 扫描流程。无需后端代理即可完整演示路径 A（本地速览报告）。

---

## 2. 后端代理部署

路径 B（深度 AI 分析）需要 Cloudflare Worker 代理转发 DeepSeek 请求。客户端不持有 API Key。

### 详细步骤

完整部署说明见 [`../proxy/README.md`](../proxy/README.md)，逐项检查清单见 [`../proxy/DEPLOY-CHECKLIST.md`](../proxy/DEPLOY-CHECKLIST.md)。核心流程：

1. **安装 Wrangler 并登录**

   ```bash
   npm install -g wrangler
   wrangler login
   ```

2. **设置密钥**（交互式输入，不写入文件）

   ```bash
   cd proxy
   wrangler secret put DEEPSEEK_API_KEY   # 粘贴你的 DeepSeek API Key
   wrangler secret put PROXY_TOKEN        # 自定义一个防滥用 token
   ```

3. **部署**

   ```bash
   wrangler deploy
   ```

   部署完成后输出 Worker URL，形如 `https://exposed-proxy.<account>.workers.dev`。

4. **部署后验证**（见 DEPLOY-CHECKLIST.md）

   - 带 `X-Proxy-Token` 请求 `/api/analyze` 返回 200 + SSE 流
   - 不带 token 返回 401
   - 连续 4 次请求第 4 次返回 429（限流：单 IP 每分钟 3 次、每日 50 次）

### 代理接口规范

- 端点：`POST /api/analyze`
- 请求头：`X-Proxy-Token: <PROXY_TOKEN>`、`Content-Type: application/json`
- 请求体：`{ "prompt": string, "requestId": string }`
- 响应：`text/event-stream`（透传 DeepSeek 的 SSE 流）
- 日志：仅记录 `{ requestId, ip, timestamp, responseCode }`，**绝不记录 prompt body**

---

## 3. 客户端配置代理地址

部署完代理后，需让客户端知道代理 URL 与防滥用 token。配置文件位于 `main/ai/proxy-client-config.js`：

```js
module.exports = {
  proxyUrl:
    process.env.EXPOSED_PROXY_URL ||
    'https://exposed-proxy.example.workers.dev/api/analyze',
  proxyToken: process.env.EXPOSED_PROXY_TOKEN || 'public-demo-token',
  requestTimeoutMs: 60000,
};
```

### 方式一：修改配置文件（打包前）

将 `proxyUrl` 改为部署后的 Worker URL，`proxyToken` 改为部署时设置的 `PROXY_TOKEN` 值。修改后重新打包客户端。

### 方式二：环境变量（运行时覆盖，推荐演示用）

不修改源码，通过环境变量注入。启动客户端前设置：

```bash
# Windows PowerShell
$env:EXPOSED_PROXY_URL="https://exposed-proxy.<account>.workers.dev/api/analyze"
$env:EXPOSED_PROXY_TOKEN="<你的 PROXY_TOKEN>"
npm start

# macOS / Linux
export EXPOSED_PROXY_URL=https://exposed-proxy.<account>.workers.dev/api/analyze
export EXPOSED_PROXY_TOKEN=<你的 PROXY_TOKEN>
npm start
```

> 配置文件中的默认值 `https://exposed-proxy.example.workers.dev` 与 `public-demo-token` 仅为占位，**未部署代理时路径 B 会失败**，需切换至路径 A。

---

## 4. macOS 无签名运行

Exposed 当前未进行 Apple 代码签名与公证（v2.0 将考虑正式签名）。首次运行 `.dmg` 安装后的应用，可能被 Gatekeeper 拦截。

完整指引见 [`../build/MACOS-RUN-GUIDE.md`](../build/MACOS-RUN-GUIDE.md)。三种解决方法：

### 方法 1：右键打开（推荐）

1. 在"访达"中找到 Exposed 应用
2. **按住 Control 键**点击应用图标（或右键）
3. 选择"打开"
4. 在弹出的对话框中点击"打开"

### 方法 2：终端移除隔离属性

```bash
xattr -cr /Applications/Exposed.app
```

然后双击运行。

### 方法 3：系统偏好设置

1. 双击应用，看到"无法打开"提示
2. 打开"系统偏好设置" → "安全性与隐私"
3. 底部应出现"仍要打开"按钮，点击即可

> 此应用是开源的隐私教育工具，不含恶意代码。未签名仅因团队暂无 Apple Developer 账号。

---

## 5. 演示现场网络故障预案

路径 A（本地速览报告）**完全离线**，不依赖任何网络，可作为演示兜底。路径 B（深度 AI 分析）依赖代理与 DeepSeek 服务，存在故障风险。

### 故障场景与应对

| 场景 | 表现 | 应对 |
|------|------|------|
| 现场无网络 / 网络不稳 | AI 请求超时或无法连接代理 | 直接演示路径 A（本地模式全程离线） |
| 代理不可用（Worker 未部署 / URL 错误） | `report:ai:error` 事件，提示"AI 分析不可用" | 客户端已内置降级提示"建议切换至本地速览报告"，按提示返回 Step 5 选路径 A |
| 代理限流（429） | 单 IP 每分钟超 3 次或每日超 50 次 | 等待 1 分钟后重试，或直接演示路径 A |
| DeepSeek 服务波动 | SSE 流中断或返回 5xx | 切换路径 A |

### 演示前准备

1. **预录兜底视频**：录制完整的路径 A 演示流程（约 4 分钟），含本地规则引擎报告生成，存于本地。网络故障时直接播放。
2. **优先演示路径 A**：现场网络不可靠时，跳过路径 B，仅演示路径 A 即可完整展示应用核心理念。
3. **验证代理可用**：演示前用 `curl` 验证代理端点返回 200 + SSE 流（见 DEPLOY-CHECKLIST.md）。

### 路径 A 离线保证

- 本地规则引擎（`main/ai/local-reporter.js`）无任何网络请求
- 公网 IP 在本地模式下不查询外部 API，仅标注"本地模式不请求"
- 评分确定性可复现：同一台机器同一时刻采集相同数据，分数恒定
- 即使断网，路径 A 仍能完整产出：总评分 + 五维度雷达图 + Top 3 风险 + 命中规则 + 改善建议
