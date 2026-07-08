# Exposed — 数字赤裸实录

桌面端隐私教育工具。启动后逐条揭示它从用户电脑上读取到的系统信息（CPU / 内存 / 网络 / 进程 / 文件系统等约 82 个数据点），最后生成"隐私暴露报告"。报告有两种模式：本地规则引擎（离线）与 DeepSeek AI 分析（字段级同意 + 后端代理）。

> **逆向透明 —— 让软件告诉你，软件能看到你多少。**

一个真正运行在本机的桌面程序，能在你无感知的情况下读取多少操作系统级数据？Exposed 把这个问题变成一份你可以亲眼看到的档案。它不是监控工具，也不存储任何数据——关闭即消失。

## 技术栈

- **Electron 28** + HTML / CSS / Vanilla JS（渲染进程，无前端框架）
- **Node.js 主进程** + [systeminformation](https://github.com/sebhildebrandt/systeminformation)（跨平台系统信息采集）
- 纯 JS 项目，类型安全通过 JSDoc 提供（`shared/types.js`）
- **electron-builder** 打包（Windows nsis / macOS dmg / Linux AppImage）
- **Cloudflare Worker** 后端代理（持有 DeepSeek API Key，客户端不持密钥）
- 跨平台命令差异通过 `process.platform` 分发，`child_process.exec` 异步执行

## 目录结构

```
Exposed/
├── main/                  # Electron 主进程
│   ├── index.js                 # 主进程入口，创建窗口与状态机
│   ├── state-machine.js         # 应用状态机（9 个状态的有限自动机）
│   ├── ipc-handlers.js          # IPC 处理器（采集、报告、AI 流式）
│   ├── collector-runner.js      # 采集调度器（10 模块并发，按模块批量 IPC 推送）
│   ├── preload.js               # contextBridge 预加载脚本
│   ├── collectors/              # 10 个采集模块
│   └── ai/                      # 规则引擎 + Prompt 裁剪 + DeepSeek 客户端
│       ├── local-reporter.js         # 路径 A：本地规则引擎（27 条规则）
│       ├── prompt-builder.js          # 路径 B：按同意状态裁剪 Prompt
│       ├── deepseek-client.js         # SSE 流式请求客户端
│       └── proxy-client-config.js     # 代理地址配置
├── renderer/              # 渲染进程（暗黑文艺风 UI，#0a0a0a 背景）
│   ├── index.html               # 主页面（6 个 Step 容器 + 隐私声明 Modal + 同意 Modal）
│   ├── styles/main.css          # 暗色主题样式
│   └── scripts/                 # 流程控制、数据卡片、指纹、报告渲染、Markdown 解析
├── shared/                # 主进程 + 渲染进程共用的接口契约
│   └── types.js                 # DataPoint / CollectorModule / CollectResult / IPC_CHANNELS（JSDoc）
├── proxy/                 # Cloudflare Worker 后端代理
│   ├── worker.js                # Worker 源码（SSE 透传 + 限流）
│   ├── wrangler.toml            # Cloudflare 配置
│   ├── README.md                # 代理部署说明
│   └── DEPLOY-CHECKLIST.md      # 部署检查清单
├── build/                 # electron-builder 资源
│   └── MACOS-RUN-GUIDE.md       # macOS 无签名运行指引
├── docs/                  # 项目文档
│   ├── INTERFACE.md             # 接口契约说明
│   ├── DEPLOYMENT.md            # 部署指引
│   └── DEMO-SCRIPT.md           # 演示大纲
└── .trae/specs/           # 项目 Spec（不要修改）
```

## 快速开始

### 环境要求

- **Node.js 18+**（Electron 28 的最低要求）
- npm（随 Node 安装）
- 联网环境（首次 `npm install` 需拉取 electron 二进制）

### 安装与运行

```bash
# 安装依赖
npm install

# 开发模式启动（自动打开 DevTools）
npm run dev

# 普通启动
npm start

# 代码检查
npm run lint
```

启动后将依次进入：隐私声明 → 启动画面 → 扫描 → 逐条揭露 → 数据汇总 → 报告选择 → 收尾，共 6 步。

## 采集模块清单

10 个采集模块，共约 82 个数据点（部分数据点在某些平台或权限下可能降级为"未检测"）：

| # | 模块 id | category | 数据点数 | 覆盖内容 |
|---|---------|----------|:--------:|----------|
| 1 | `hardware` | hardware | 15 | 主机名、CPU 型号/核心/架构/频率、内存总量/可用/使用率、硬盘总量/已用/使用率、运行时间、主板型号、设备序列号、GPU 型号 |
| 2 | `os` | os | 8 | 操作系统名称/版本、内核、架构、桌面环境、语言区域、用户名、主目录 |
| 3 | `network` | network | 12 | 网络接口、内网 IP、公网 IP（本地模式不请求）、MAC 地址、WiFi SSID、网关、DNS、连接状态、代理、hosts 条目、监听端口、VPN 判断 |
| 4 | `software` | software | 5 | 安装软件总数、常用软件列表、默认浏览器、默认编辑器、Shell 类型 |
| 5 | `filesystem` | filesystem | 10 | 桌面/下载/文档文件数、目录大小、Git 配置存在、SSH 密钥存在、AWS 配置存在、Docker 配置存在、npm 全局包数、最近修改文件名 |
| 6 | `processes` | processes | 7 | 总进程数、用户进程数、最耗内存/CPU Top 5、浏览器/IDE/运行时进程数 |
| 7 | `env` | env | 5 | 剪贴板（仅字节数与类型）、PATH、EDITOR、基础环境变量、自定义环境变量数 |
| 8 | `devtools` | devtools | 8 | Node/Python/Java/Git/Docker 版本、Docker 容器数、Docker 镜像数、包管理器版本 |
| 9 | `behavior` | behavior | 7 | Shell 历史行数、应用启动时长、用户停留时长、鼠标移动/按键/焦点切换/窗口缩放次数 |
| 10 | `advanced` | advanced | 5 | 显示器数量/分辨率/缩放、USB 设备数、系统主题配色 |

> 隐私原则：不读取文件内容，只统计元数据；不读取 SSH 私钥内容，只判断存在性；剪贴板仅显示字节数与类型；环境变量仅显示数量与标准变量名。

## 双模式报告

### 路径 A — 本地速览报告（推荐）

- **完全离线**，不发起任何网络请求
- 本地规则引擎（`main/ai/local-reporter.js`，27 条规则）按五维度（系统指纹 / 网络暴露 / 软件习惯 / 文件敏感性 / 行为模式）评估
- 评分公式：`score = min(100, 30 + sum(命中规则 weight))`，分四档（低/中/高/极高）
- 输出：总评分 + 五维度雷达图 + Top 3 风险点 + 命中规则明细 + 改善建议
- **确定性可复现**：同一台机器同一时刻采集相同数据，分数恒定
- 公网 IP 在本地模式下不主动查询外部 API，仅标注"本地模式不请求"

### 路径 B — 深度 AI 分析

- **字段级同意 Modal**：高敏感字段（序列号 / IP / MAC / SSID / 进程名 / 环境变量值）默认不勾选，需用户主动授权才会发送
- 未勾选字段在 Prompt 中替换为 `[用户未授权此项]`，整个分组未勾选则整段省略
- Prompt 经主进程裁剪后发送至后端代理，代理持有 DeepSeek API Key 并以 SSE 流式返回
- 客户端只持有代理地址 + 防滥用 token（非密钥）
- 同意状态不持久化，关闭应用即失效，每次生成 AI 报告都需重新逐字段同意
- 失败降级：网络故障 / 限流时代理不可用，提示"AI 分析不可用，建议切换至本地速览报告"

## 构建与打包

使用 electron-builder 打包为三平台发行版，产物输出到 `dist/`：

```bash
# Windows（nsis 安装包，产出 dist/Exposed Setup x.x.x.exe）
npm run build -- --win

# macOS（dmg，产出 dist/Exposed-x.x.x.dmg）
npm run build -- --mac

# Linux（AppImage，产出 dist/Exposed-x.x.x.AppImage）
npm run build -- --linux

# 当前平台
npm run build
```

> macOS 当前未进行 Apple 代码签名与公证，首次运行需右键打开或移除隔离属性，详见 [`build/MACOS-RUN-GUIDE.md`](build/MACOS-RUN-GUIDE.md)。

完整部署流程见 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)。

## 后端代理部署

路径 B 的 DeepSeek 请求需经 Cloudflare Worker 代理转发。客户端不持有 API Key。

详细部署步骤见：

- [`proxy/README.md`](proxy/README.md) — 端点、鉴权、限流、密钥设置、部署命令
- [`proxy/DEPLOY-CHECKLIST.md`](proxy/DEPLOY-CHECKLIST.md) — 部署前 / 部署后逐项检查清单

部署完成后，将 Worker URL 与 `PROXY_TOKEN` 填入 [`main/ai/proxy-client-config.js`](main/ai/proxy-client-config.js)，或通过环境变量 `EXPOSED_PROXY_URL` / `EXPOSED_PROXY_TOKEN` 覆盖。

## 隐私声明

- **本地速览模式**：所有采集数据完全留在本机，规则引擎离线生成报告，不向任何服务器发送任何数据。公网 IP 不主动查询外部 API。
- **深度 AI 模式**：你将逐项选择哪些数据发送给 DeepSeek AI。高敏感数据默认不勾选，需主动授权才会发送。数据经后端代理转发，代理仅记录元数据（requestId / ip / timestamp / responseCode），**绝不记录 prompt body**。
- 本应用不存储任何数据到硬盘，关闭即消失。你可以随时关闭应用停止一切数据流动。
- 应用启动时展示双段隐私声明，用户确认后方可进入主流程。

## 许可证

MIT（具体条款待定 / TBD）

## 致谢

灵感来源于开源项目 [taken.](https://sinceyouarrived.world/taken)（网页级隐私暴露演示）。Exposed 在其理念基础上进一步追问：一个真正运行在本机的桌面程序，能看到你多少。

---

接口契约详见 [`docs/INTERFACE.md`](docs/INTERFACE.md)，部署指引见 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)，演示大纲见 [`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md)。
