const { contextBridge, ipcRenderer } = require('electron');

// 与 shared/types.js 的 IPC_CHANNELS 保持同步。sandbox 下无法 require 相对路径文件。
const IPC_CHANNELS = {
  STATE_CHANGE: 'state:change',
  MODULE_COLLECTED: 'collect:module',
  COLLECT_START: 'collect:start',
  COLLECT_DONE: 'collect:done',
  BEHAVIOR_UPDATE: 'behavior:update',
  GENERATE_LOCAL_REPORT: 'report:local',
  GENERATE_AI_REPORT: 'report:ai',
  AI_TOKEN: 'report:ai:token',
  AI_DONE: 'report:ai:done',
  AI_ERROR: 'report:ai:error',
  USER_ACTION: 'user:action',
  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  // Image analysis
  IMAGE_ANALYZE: 'image:analyze',
  IMAGE_TOKEN: 'image:analyze:token',
  IMAGE_DONE: 'image:analyze:done',
  IMAGE_ERROR: 'image:analyze:error',
  // Chat
  CHAT_SEND: 'chat:send',
  CHAT_TOKEN: 'chat:token',
  CHAT_DONE: 'chat:done',
  CHAT_ERROR: 'chat:error',
  CHAT_HISTORY_LIST: 'chat:history:list',
  CHAT_HISTORY_LOAD: 'chat:history:load',
  CHAT_HISTORY_DELETE: 'chat:history:delete',
  // Reports persistence
  REPORT_LIST: 'report:list',
  REPORT_LOAD: 'report:load',
  REPORT_DELETE: 'report:delete',
  REPORT_SAVE: 'report:save',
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
  onBehaviorUpdate(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.BEHAVIOR_UPDATE, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.BEHAVIOR_UPDATE, handler);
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
  settings: {
    get() {
      return ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET).then(function (res) {
        if (res && res.ok) return res.settings;
        throw new Error(res && res.message ? res.message : 'settings load failed');
      });
    },
    set(settings) {
      return ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET, settings).then(function (res) {
        if (res && res.ok) return res.settings;
        throw new Error(res && res.message ? res.message : 'settings save failed');
      });
    },
  },
  image: {
    analyze(_data) {
      return ipcRenderer.invoke(IPC_CHANNELS.IMAGE_ANALYZE, _data).then(function (res) {
        return unwrap(res, function (r) { return { requestId: r.requestId }; });
      });
    },
    onToken(cb) { const h = (_e, p) => cb(p); ipcRenderer.on(IPC_CHANNELS.IMAGE_TOKEN, h); return () => ipcRenderer.removeListener(IPC_CHANNELS.IMAGE_TOKEN, h); },
    onDone(cb) { const h = (_e, p) => cb(p); ipcRenderer.on(IPC_CHANNELS.IMAGE_DONE, h); return () => ipcRenderer.removeListener(IPC_CHANNELS.IMAGE_DONE, h); },
    onError(cb) { const h = (_e, p) => cb(p); ipcRenderer.on(IPC_CHANNELS.IMAGE_ERROR, h); return () => ipcRenderer.removeListener(IPC_CHANNELS.IMAGE_ERROR, h); },
  },
  chat: {
    send(_data) {
      return ipcRenderer.invoke(IPC_CHANNELS.CHAT_SEND, _data).then(function (res) {
        return unwrap(res, function (r) { return { requestId: r.requestId, conversationId: r.conversationId }; });
      });
    },
    onToken(cb) { const h = (_e, p) => cb(p); ipcRenderer.on(IPC_CHANNELS.CHAT_TOKEN, h); return () => ipcRenderer.removeListener(IPC_CHANNELS.CHAT_TOKEN, h); },
    onDone(cb) { const h = (_e, p) => cb(p); ipcRenderer.on(IPC_CHANNELS.CHAT_DONE, h); return () => ipcRenderer.removeListener(IPC_CHANNELS.CHAT_DONE, h); },
    onError(cb) { const h = (_e, p) => cb(p); ipcRenderer.on(IPC_CHANNELS.CHAT_ERROR, h); return () => ipcRenderer.removeListener(IPC_CHANNELS.CHAT_ERROR, h); },
    historyList() {
      return ipcRenderer.invoke(IPC_CHANNELS.CHAT_HISTORY_LIST).then(unwrapField('conversations'));
    },
    historyLoad(_id) {
      return ipcRenderer.invoke(IPC_CHANNELS.CHAT_HISTORY_LOAD, _id).then(unwrapField('conversation'));
    },
    historyDelete(_id) {
      return ipcRenderer.invoke(IPC_CHANNELS.CHAT_HISTORY_DELETE, _id).then(unwrapOk);
    },
  },
  reports: {
    list() { return ipcRenderer.invoke(IPC_CHANNELS.REPORT_LIST).then(unwrapField('reports')); },
    load(_id) { return ipcRenderer.invoke(IPC_CHANNELS.REPORT_LOAD, _id).then(unwrapField('report')); },
    delete(_id) { return ipcRenderer.invoke(IPC_CHANNELS.REPORT_DELETE, _id).then(unwrapOk); },
    save(_data) {
      return ipcRenderer.invoke(IPC_CHANNELS.REPORT_SAVE, _data).then(function (res) {
        return unwrap(res, function (r) { return { id: r.id, createdAt: r.createdAt }; });
      });
    },
  },
};

/**
 * 校验主进程返回的 `{ ok, ... }` 信封，失败时抛错，否则用 `pick` 提取数据。
 * @param {{ ok: boolean, error?: string, message?: string }} res - 主进程返回的信封
 * @param {(res: object) => any} pick - 从成功信封中提取数据的回调
 * @returns {any} 提取出的数据
 * @throws {Error} 当 ok 为 false 或 res 缺失时
 */
function unwrap(res, pick) {
  if (res && res.ok) return pick(res);
  throw new Error((res && res.message) || (res && res.error) || 'request_failed');
}

/**
 * 校验 `{ ok, ... }` 信封并返回 `true`（用于无返回数据的调用）。
 * @param {{ ok: boolean, error?: string, message?: string }} res - 主进程返回的信封
 * @returns {true}
 */
function unwrapOk(res) {
  return unwrap(res, function () { return true; });
}

/**
 * 返回一个 `.then` 回调，校验信封后提取指定字段。
 * @param {string} field - 需提取的字段名
 * @returns {(res: object) => any}
 */
function unwrapField(field) {
  return function (res) { return unwrap(res, function (r) { return r[field]; }); };
}

contextBridge.exposeInMainWorld('exposed', exposed);
