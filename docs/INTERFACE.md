# Exposed 接口契约说明

本文档描述 Exposed 主进程与渲染进程之间的接口契约，基于 `shared/types.js`。纯 JS 项目，通过 JSDoc 提供类型安全，不引入 TypeScript 编译步骤。

---

## DataPoint 结构

单个数据点的统一结构。所有采集模块产出的每一项都遵循此结构。

| 字段 | 类型 | 必填 | 含义 |
|------|------|:----:|------|
| `id` | `string` | 是 | 数据点唯一标识，采用点分命名，如 `sys.cpu.model`、`net.ip.local`、`fs.ssh.keys` |
| `category` | `string` | 是 | 所属类别，取自 `CATEGORY` 常量（见下文对照表） |
| `label` | `string` | 是 | 展示名，如 `CPU 型号`、`MAC 地址`，用于 UI 卡片标题 |
| `value` | `string\|number\|boolean\|object\|null` | 是 | 原始值。可为字符串、数值、布尔、数组或对象（如 `{used, available}`）。读取失败时为 `null` |
| `displayValue` | `string` | 是 | 格式化后的展示字符串，如 `16 GB`、`未检测`、`存在`。UI 直接渲染此字段 |
| `sensitivity` | `'low'\|'medium'\|'high'` | 是 | 敏感级别（见下文判定标准）。决定字段级同意 Modal 的默认勾选状态 |
| `sourceApi` | `string` | 是 | 采集来源，如 `os.cpus()[0].model`、`systeminformation.graphics()`、`tasklist /fo csv`。UI 卡片 tooltip 展示 |
| `explanation` | `string` | 是 | 该数据意味着什么，UI 卡片第三行文案 |
| `riskNote` | `string` | 否 | 可选风险说明，补充解释该数据点的风险点 |

构造方式：使用 `createDataPoint(partial)` 工厂函数填充默认值（`displayValue` 默认 `String(value)`，`sensitivity` 默认 `low`，`sourceApi`/`explanation` 默认空串）。

---

## CollectorModule 接口

每个采集模块必须实现此接口，由 `collector-runner.js` 调度。

| 字段 | 类型 | 含义 |
|------|------|------|
| `id` | `string` | 模块标识，如 `hardware`、`network`。与 `CollectResult.modules` 的 key 对应 |
| `category` | `string` | 模块类别，取自 `CATEGORY` 常量。通常与 `id` 相同 |
| `platforms` | `NodeJS.Platform[]` | 支持的平台列表，如 `['win32', 'darwin', 'linux']`。不在列表内的平台静默降级返回空数组 |
| `collect` | `() => Promise<DataPoint[]>` | 异步采集函数，返回数据点数组。内部异常被 runner 捕获并记入 `errors`，不中断整体流程 |

调度规则（`collector-runner.js`）：

- 10 个模块通过 `Promise.allSettled` 并发执行
- 按模块批量 IPC 推送（约 10 次而非 82 次），通过 `onModuleCollected(moduleId, points)` 回调
- 文件系统模块设 3 秒超时，超时降级显示"目录过大，跳过"
- `child_process` 使用异步 `exec`，禁用 `execSync`

---

## CollectResult 结构

采集结果汇总，由 `collector-runner.js` 产出。

| 字段 | 类型 | 含义 |
|------|------|------|
| `schemaVersion` | `1` | 结构版本号，当前固定为 1，用于未来兼容性判断 |
| `collectedAt` | `number` | 采集完成的时间戳（`Date.now()`） |
| `platform` | `NodeJS.Platform` | 采集时的平台，如 `win32` / `darwin` / `linux` |
| `modules` | `Object<string, DataPoint[]>` | 以模块 id 为 key、数据点数组为 value 的映射，如 `{ hardware: [...], network: [...] }` |
| `errors` | `Object<string, string>` | 模块级错误信息，key 为模块 id，value 为错误 message。正常情况下为空对象 |

---

## IPC 通道清单

`IPC_CHANNELS` 定义了主进程与渲染进程之间的 10 个通道。方向标注：`R→M` 表示渲染进程发起、主进程响应；`M→R` 表示主进程主动推送到渲染进程。

| # | 通道名 | 常量 key | 方向 | 触发方式 | 数据格式 / 用途 |
|---|--------|----------|:----:|----------|------------------|
| 1 | `state:change` | `STATE_CHANGE` | M→R | `webContents.send` | 状态机迁移广播。Payload：`{ from: APP_STATE, to: APP_STATE }` |
| 2 | `collect:module` | `MODULE_COLLECTED` | M→R | `webContents.send` | 单模块采集完成推送。Payload：`{ moduleId: string, dataPoints: DataPoint[] }`。整个采集过程约推送 10 次 |
| 3 | `collect:start` | `COLLECT_START` | R→M | `ipcMain.handle` | 触发完整采集。无入参，返回 `CollectResult`。同时迁移状态 `COLLECTING → REVEALING` |
| 4 | `collect:done` | `COLLECT_DONE` | M→R | `webContents.send` | 全部采集完成推送。Payload：`CollectResult`。与 handle 返回值内容一致，但通过事件到达渲染层 |
| 5 | `report:local` | `GENERATE_LOCAL_REPORT` | R→M | `ipcMain.handle` | 生成本地规则引擎报告。无入参，返回 `{ mode: 'local', score, level, color, radar, radarMax, topRisks, hitRules, suggestions, markdown }`。无采集结果时返回 `{ mode, error: 'no_collect_result', markdown }` |
| 6 | `report:ai` | `GENERATE_AI_REPORT` | R→M | `ipcMain.handle` | 启动 AI 流式分析。入参：`consentState: Object<id, boolean>`（字段勾选状态）。返回 `{ ok: true, requestId, mode: 'ai' }`。实际报告内容通过 `AI_TOKEN` / `AI_DONE` / `AI_ERROR` 流式推送 |
| 7 | `report:ai:token` | `AI_TOKEN` | M→R | `webContents.send` | AI 报告 SSE token 片段。Payload：`string`（单次 delta 内容）。渲染层逐段拼接并打字机渲染 |
| 8 | `report:ai:done` | `AI_DONE` | M→R | `webContents.send` | AI 流式完成。Payload：`{ requestId: string }`。同时迁移状态至 `DONE` |
| 9 | `report:ai:error` | `AI_ERROR` | M→R | `webContents.send` | AI 失败。Payload：`{ requestId, message, suggestion: 'AI 分析不可用，建议切换至本地速览报告', statusCode? }` |
| 10 | `user:action` | `USER_ACTION` | R→M | `ipcMain.handle` | 通用用户动作。入参：`{ type: string, ...payload }`。支持的 type：`privacy_ack`（隐私声明确认）、`start_scan`（开始扫描，迁移至 SCANNING）、`reveal_done`（揭露完成，迁移至 READY）、`behavior_counts`（合并渲染进程行为计数 `{ mouseMoves, keyPresses, focusSwitches, resizes }`）。返回 `{ ok: boolean, state: APP_STATE }` |

### 状态机（APP_STATE）

9 个状态的有限自动机，合法迁移路径如下：

```
INIT → PRIVACY_ACK → SCANNING → COLLECTING → REVEALING → READY
                                                       ↘
                                              REPORT_LOCAL → DONE
                                              REPORT_AI_GENERATING → DONE
```

`READY` 状态可迁移至 `REPORT_LOCAL` 或 `REPORT_AI_GENERATING`，二者最终都到达 `DONE`。非法迁移会抛错。

---

## 采集模块 id 与 category 对照表

| 模块 id | category 常量 | category 值 | 平台支持 | 数据点示例 |
|---------|---------------|-------------|----------|------------|
| `hardware` | `CATEGORY.HARDWARE` | `hardware` | win32 / darwin / linux | `hw.cpu.model`、`hw.system.serial`、`hw.gpu.model` |
| `os` | `CATEGORY.OS` | `os` | win32 / darwin / linux | `os.username`、`os.locale`、`os.homedir` |
| `network` | `CATEGORY.NETWORK` | `network` | win32 / darwin / linux | `net.ip.local`、`net.mac`、`net.wifi.ssid` |
| `software` | `CATEGORY.SOFTWARE` | `software` | win32 / darwin / linux | `sw.installed.count`、`sw.default.browser` |
| `filesystem` | `CATEGORY.FILESYSTEM` | `filesystem` | win32 / darwin / linux | `fs.ssh.keys`、`fs.aws.config`、`fs.npm.global` |
| `processes` | `CATEGORY.PROCESSES` | `processes` | win32 / darwin / linux | `proc.top.mem`、`proc.browsers` |
| `env` | `CATEGORY.ENV` | `env` | win32 / darwin / linux | `env.clipboard`、`env.path`、`env.custom` |
| `devtools` | `CATEGORY.DEVTOOLS` | `devtools` | win32 / darwin / linux | `devtools.node`、`devtools.docker.containers` |
| `behavior` | `CATEGORY.BEHAVIOR` | `behavior` | win32 / darwin / linux | `behavior.shellHistory`、`behavior.mouseMoves` |
| `advanced` | `CATEGORY.ADVANCED` | `advanced` | win32 / darwin / linux | `advanced.displayCount`、`advanced.usb`、`advanced.theme` |

> `CATEGORY` 共定义 10 个值，与模块 id 一一对应。`REPORT_MODE` 另定义 `local` / `ai` 两个值。

---

## 敏感级别判定标准

`sensitivity` 字段决定字段级同意 Modal 的默认勾选状态（`high` 默认不勾选，其余默认勾选），也影响 UI 展示与 Prompt 裁剪。

### high（高敏感）

可直接唯一标识个人 / 设备 / 物理位置，或本身含高价值凭据线索。**同意 Modal 中默认不勾选**。

判定标准（满足任一）：

- 可唯一标识一台物理设备：设备序列号（`hw.system.serial`）、MAC 地址（`net.mac`）
- 可定位物理位置或网络出口：公网 IP（`net.ip.public`）、内网 IP（`net.ip.local`）、WiFi SSID（`net.wifi.ssid`）
- 可关联账户身份：用户名（`os.username`）
- 可能含密码 / OTP / 凭据：剪贴板内容（`env.clipboard`）、自定义环境变量数（`env.custom`）
- 可能泄露正在处理的工作内容：最耗内存 / CPU Top 5 进程名（`proc.top.mem`、`proc.top.cpu`）

### medium（中敏感）

单独不能唯一标识个人，但与其他字段组合可缩小身份范围，或反映用户习惯 / 偏好 / 内部网络拓扑。**同意 Modal 中默认勾选**。

判定标准（满足任一）：

- 设备指纹组成部分：主机名（`hw.hostname`）、CPU 型号（`hw.cpu.model`）、主板型号（`hw.system.model`）、GPU 型号（`hw.gpu.model`）
- 可推断身份或偏好：语言区域（`os.locale`）、用户主目录（`os.homedir`）、网络接口列表（`net.interfaces.list`）、默认网关（`net.gateway`）、DNS 服务器（`net.dns`）、代理设置（`net.proxy`）、监听端口（`net.listening.ports`）、VPN 判断（`net.vpn`）
- 凭据 / 配置存在性：Git 配置（`fs.gitconfig`）、SSH 密钥存在（`fs.ssh.keys`）、AWS 配置（`fs.aws.config`）
- 可推断技术栈：PATH 环境变量（`env.path`）、Shell 历史行数（`behavior.shellHistory`）

### low（低敏感）

通用系统规格、统计计数、版本号。单独无法识别个人，仅作为系统画像的背景信息。**同意 Modal 中默认勾选**。

判定标准（满足任一）：

- 硬件规格：CPU 核心数 / 架构 / 频率、内存总量 / 可用 / 使用率、硬盘总量 / 已用 / 使用率、运行时间
- 系统信息：操作系统名称 / 版本 / 内核 / 架构 / 桌面环境
- 软件统计：安装软件总数、常用软件列表、默认浏览器 / 编辑器 / Shell、开发工具版本、Docker 容器 / 镜像数
- 文件统计：桌面 / 下载 / 文档文件数、目录大小、npm 全局包数、最近修改文件名、Docker 配置存在
- 行为统计：应用启动时长、用户停留时长、鼠标移动 / 按键 / 焦点切换 / 窗口缩放次数
- 高级项：显示器数量 / 分辨率 / 缩放、USB 设备数、系统主题、网络连接状态、hosts 条目数、浏览器 / IDE / 运行时进程数、基础环境变量名、EDITOR
