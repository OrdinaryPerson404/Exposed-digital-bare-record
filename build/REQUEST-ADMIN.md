# Windows 管理员权限配置

Exposed 在 Windows 上默认以当前用户权限运行（`asInvoker`），不强制提权。
如需让应用每次启动时请求管理员权限（UAC 弹窗），可按以下步骤切换。

## 配置位置

文件：`package.json` → `build.win.requestedExecutionLevel`

## 可选值

| 值 | 行为 | 适用场景 |
|---|---|---|
| `asInvoker` | 以启动进程的权限运行，不弹 UAC（默认） | 隐私教育工具的常规场景 |
| `requireAdministrator` | 每次启动都请求管理员权限（强制 UAC） | 需要读取受限系统资源时 |
| `highestAvailable` | 用当前用户可获得的最高权限运行 | 介于两者之间 |

## 切换为请求管理员权限

1. 打开 `package.json`
2. 找到 `build.win.requestedExecutionLevel` 字段
3. 将值由 `asInvoker` 改为 `requireAdministrator`：

```json
"win": {
  "target": ["nsis"],
  "icon": "build/icon.png",
  "requestedExecutionLevel": "requireAdministrator"
}
```

4. 重新打包：`npm run build:win`
5. 安装后运行，将出现 UAC 提权弹窗

## 默认策略

当前默认 `asInvoker`，原因：
- 采集系统信息（CPU / 内存 / 网络 / 进程）大多不需要管理员权限
- 强制提权会触发 UAC 弹窗，降低用户体验
- 隐私教育工具不应让用户产生"高危软件"的误感

如未来某些采集模块（如读取其他用户进程详细信息）确实需要提权，
再按需切换为 `requireAdministrator`，并在隐私声明中告知用户。
