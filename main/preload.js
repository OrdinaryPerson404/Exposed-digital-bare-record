const { contextBridge, ipcRenderer } = require('electron');

// 与 shared/types.js 的 IPC_CHANNELS 保持同步。sandbox 下无法 require 相对路径文件。
const IPC_CHANNELS = {
  STATE_CHANGE: 'state:change',
  MODULE_COLLECTED: 'collect:module',
  COLLECT_START: 'collect:start',
  COLLECT_DONE: 'collect:done',
  GENERATE_LOCAL_REPORT: 'report:local',
  GENERATE_AI_REPORT: 'report:ai',
  AI_TOKEN: 'report:ai:token',
  AI_DONE: 'report:ai:done',
  AI_ERROR: 'report:ai:error',
  USER_ACTION: 'user:action',
};

const exposed = {
  onStateChange(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.STATE_CHANGE, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.STATE_CHANGE, handler);
  },
  onModuleCollected(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.MODULE_COLLECTED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.MODULE_COLLECTED, handler);
  },
  startCollect() {
    return ipcRenderer.invoke(IPC_CHANNELS.COLLECT_START);
  },
  onCollectDone(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.COLLECT_DONE, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.COLLECT_DONE, handler);
  },
  generateLocalReport() {
    return ipcRenderer.invoke(IPC_CHANNELS.GENERATE_LOCAL_REPORT);
  },
  generateAiReport(consentState) {
    return ipcRenderer.invoke(IPC_CHANNELS.GENERATE_AI_REPORT, consentState);
  },
  onAiToken(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.AI_TOKEN, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.AI_TOKEN, handler);
  },
  onAiDone(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.AI_DONE, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.AI_DONE, handler);
  },
  onAiError(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.AI_ERROR, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.AI_ERROR, handler);
  },
  sendUserAction(action) {
    return ipcRenderer.invoke(IPC_CHANNELS.USER_ACTION, action);
  },
};

contextBridge.exposeInMainWorld('exposed', exposed);
