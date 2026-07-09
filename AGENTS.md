# AGENTS.md — Exposed 三 Agent 协作规范

本文件是本仓库的 agent 协作约定。任何 AI agent 在此仓库工作时**必须先读完本文件**，并遵守其中的文件归属、流程、代码与契约规范。

本项目是纯 JS + JSDoc 的 Electron 桌面应用，不引入 TypeScript、不引入编译步骤。所有规范锚定到现有结构与工具链，不重构目录。

---

## 1. 核心机制：任务即文件范围

三个 agent 并行的最大风险是**并发编辑同一文件导致静默回滚**（本仓库已发生过：并行 Edit 调用回滚多处改动，靠顺序单改修复）。根本防护是让两个 agent 在同一波次内绝不触碰同一文件。

### 1.1 文件归属注册表

维护 `.agent-claims.json`（git 跟踪），记录当前波次的文件归属：

```json
{
  "wave": "2026-07-09-A",
  "claims": {
    "main/collectors/network.js": "agent-b",
    "renderer/scripts/data-cards.js": "agent-a",
    "shared/types.js": "agent-c"
  }
}
```

- 编辑任何文件前**必须先读 `.agent-claims.json`**；若文件未被自己认领，禁止直接 Edit。
- 未认领的文件如需修改：在任务卡提 comment 请求认领，或拆分到下一波次。
- 注册表由当波编排者（见 1.3）在波次开始时写入，波次结束合并后清空。

### 1.2 任务 = 文件清单

每个任务卡必须带 `files` 字段，列出该任务可触碰的全部文件。编排者保证同一波次内任意两个任务的 `files` 集合**不相交**。跨文件协调需求拆成独立集成任务，串行执行。

### 1.3 轮值编排

三 agent 中**不设常驻协调者**，每波次由一个 agent 临时担任编排者：
- 负责拆任务、分配文件范围、写 `.agent-claims.json`
- 编排者**不参与该波次的实现编码**（避免既分任务又改代码的利益冲突）
- 下一波次轮换

---

## 2. 协作流程（分钟级波次制）

不采用人类节奏的每日对齐/周回顾。改为波次制：

```
拆分(编排者) → 认领 → 并行实现 → 自检 → 集成合并 → 下一波
   ≤2min      ≤1min    按任务      自动     ≤3min
```

| 阶段 | 准入 | 准出（自动校验） |
|------|------|----------------|
| 拆分 | 任务清单已确认 | 每任务有 `files` 且互不相交 |
| 并行实现 | `.agent-claims.json` 已写 | `npm run lint` 过、`npm test` 过、契约校验过 |
| 集成合并 | 各分支自检全绿 | 集成后 `npm test` 仍全绿、无冲突 |

- 阻塞处理：卡住超过 **10 分钟**即在任务卡标注 `blocked`，编排者重新分配文件范围。
- 同步形式：全部通过任务卡评论异步进行，不开会。

---

## 3. 代码规范

### 3.1 语言与类型

- **纯 JS + JSDoc**，不引入 TypeScript、不引入编译步骤。
- 共享类型一律以 `@typedef` 写在 `shared/types.js`，**这是唯一的类型事实源**。
- 类型不确定时用 JSDoc `@type` 标注，禁止 `// @ts-ignore` 之类。

### 3.2 目录结构（尊重现状，不重构）

```
main/              # 主进程
  collectors/      # 10 个采集器
  ai/              # 本地报告 + AI 客户端
  utils/
  state-machine.js / ipc-handlers.js / collector-runner.js
renderer/scripts/  # 渲染进程
shared/types.js    # 契约类型事实源
proxy/             # Cloudflare Worker
test/              # *.test.js，node --test
docs/              # INTERFACE.md 等人读文档
```

### 3.3 工具链（用现有的，不新增）

| 用途 | 命令 | 备注 |
|------|------|------|
| Lint | `npm run lint` | `eslint:recommended`，`no-unused-vars: off` |
| 测试 | `npm test` | `node --test`，Node 内置 |
| 格式化 | `npm run format` | prettier |
| 构建 | `npm run build` | electron-builder |

- **不引入 husky/lint-staged**，agent 在 commit 前自行跑 `npm run lint && npm test`。
- 运行时依赖仅 `systeminformation`，新增依赖需在任务卡说明理由。

### 3.4 命名约定

- 文件 kebab-case、常量 UPPER_SNAKE、`@typedef` 名 PascalCase
- 变量/函数 camelCase，私有成员前缀 `_`
- IPC 通道 `<domain>:<action>`（如 `state:change`、`report:ai:token`），集中定义于 `shared/types.js` 的 `IPC_CHANNELS`，**禁止硬编码字符串**。

### 3.5 错误处理

- IPC handler 返回 `{ ok: true, ... }` 或 `{ ok: false, error: '<CODE>', message? }`。
- 错误码命名 `MODULE_REASON`（如 `COLLECTOR_TIMEOUT`、`REPORT_NO_RESULT`）。
- 不引入 HTTP 风格的 `{ code, message, data, traceId }`。
- 边界（IPC handler、网络请求、文件 IO）必须 try/catch，禁止裸 `throw new Error()`。

### 3.6 测试

- 测试文件 `test/*.test.js`，用 `node --test`，与源文件命名对应。
- 每个公共函数至少 1 个用例，边界用例必测。
- 新增公共 API 必须随附测试。

---

## 4. 接口契约规范

### 4.1 事实源（单一，不另起）

- **类型**：`shared/types.js`（JSDoc `@typedef` + 常量 `SENSITIVITY` / `CATEGORY` / `REPORT_MODE` / `APP_STATE` / `IPC_CHANNELS`）
- **文档**：`docs/INTERFACE.md`（人读，含 IPC 通道表 / 状态机 / 敏感级别判定）
- 二者必须一致：`docs/INTERFACE.md` 的字段表与 `shared/types.js` 的 `@typedef` 一一对应。
- **禁止**新建 `docs/contracts/` 或 `src/shared/contracts/` 等并行契约源。

### 4.2 契约变更流程

1. 改 `shared/types.js` 的 `@typedef`（类型源）
2. 同步改 `docs/INTERFACE.md` 对应字段表
3. 改相关 Mock / 测试
4. 一个 PR 内完成上述全部，CI 校验"文档字段 ↔ typedef 字段"一致
5. 至少 1 个其他 agent review

### 4.3 自动一致性校验

`test/contract-consistency.test.js`（待实现）解析 `shared/types.js` 的 `@property` 与 `docs/INTERFACE.md` 的字段表，断言两者字段集合相等，防止文档与代码漂移。

---

## 5. 版本控制

### 5.1 分支模型

```
main                          # 始终可发布
└── <task-id>-<short-desc>    # 每任务一支，从 main 拉
```

- 合并方式：**Squash merge**，保持历史整洁。
- 发布由人触发，不设 develop/release 长期分支。

### 5.2 提交规范（Conventional Commits）

```
<type>(<scope>): <subject>
```

- type：`feat | fix | docs | refactor | test | chore | perf`
- scope：`collector | reporter | ipc | renderer | worker | contract`
- subject：祈使句，≤50 字符
- 示例：`feat(collector): 新增网络环境采集器`

### 5.3 PR 准出（CI 强制）

- [ ] `npm run lint` 零告警
- [ ] `npm test` 全绿
- [ ] 契约一致性测试通过
- [ ] 改动文件均在 `.agent-claims.json` 认领范围内
- [ ] 至少 1 个其他 agent approve

---

## 6. 并发与冲突防护

针对已发生的回滚事故，设三道防线：

1. **首要防线**：第 1.1 节的文件归属注册表，从源头避免两 agent 同改一文件。
2. **次级防线**：agent 收到 Edit 工具"文件已被修改"错误时，**禁止重试同一 Edit**，改为重新 Read 后再 Edit（上次事故的直接诱因）。
3. **集成顺序**：同一波次的多个 PR 按 `.agent-claims.json` 顺序逐个 squash merge，每个合并后立即重跑 `npm test`，发现退化立即回滚该 PR。
4. **共享文件保护**：`shared/types.js`、`docs/INTERFACE.md` 这类高频共享文件，波次内只允许一个 agent 修改（通常归编排者或契约负责人）。

---

## 7. 验收标准

### 代码
- `npm run lint` / `npm test` 全绿
- 无 `console.log` 残留（除非 collector 调试且已标注）
- 无未关联 issue 的 TODO

### 接口
- `shared/types.js` 与 `docs/INTERFACE.md` 字段一致（自动校验）
- 新增 IPC 通道已注册进 `IPC_CHANNELS` 常量
- 错误返回符合 `{ ok, ... }` 形状

### 集成
- 集成后 `npm test` 仍全绿
- 性能不退化：采集 ≤30s，本地报告生成 ≤5s

---

## 附：角色速查

| 角色 | 主责 | 不参与 |
|------|------|--------|
| 当波编排者 | 拆任务、分配文件范围、写 `.agent-claims.json`、改共享契约文件 | 该波实现编码 |
| 实现 agent A/B/C | 各自认领范围内的编码与自检 | 编排、他人认领文件 |

每波轮换编排者。角色不与具体 agent 绑定。
