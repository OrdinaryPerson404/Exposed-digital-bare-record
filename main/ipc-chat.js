'use strict';

/**
 * 对话相关 IPC 处理器。
 * - 持久化目录：{userData}/conversations/{id}.json
 * - userData 路径优先级：process.env.EXPOSED_USER_DATA > electron app.getPath('userData') > cwd
 *   （与 settings-store.js 保持一致，便于在非 Electron 环境下做单元测试）。
 *
 * 通道：
 *   CHAT_SEND           { messages, model, context, conversationId? } -> { ok, requestId, conversationId }
 *   CHAT_HISTORY_LIST   ()                                            -> { ok, conversations: [...] }
 *   CHAT_HISTORY_LOAD   (id)                                          -> { ok, conversation }
 *   CHAT_HISTORY_DELETE (id)                                          -> { ok }
 *
 * 流式 token / 完成 / 出错通过 CHAT_TOKEN / CHAT_DONE / CHAT_ERROR 推送到渲染端。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ipcMain } = require('electron');
const { IPC_CHANNELS } = require('../shared/types');
const { loadSettings, getEffectiveAiConfig } = require('./settings-store');
const { streamChat } = require('./ai/chat-client');

const CONVERSATIONS_DIR = 'conversations';
const TITLE_MAX_LEN = 50;

let electronApp = null;
try {
  // 测试环境（非 Electron）下 require('electron') 可能抛错或返回空对象，惰性获取 app。
  electronApp = require('electron').app;
} catch (_e) {
  electronApp = null;
}

/**
 * 返回当前应使用的 userData 目录。
 * @returns {string}
 */
function getUserDataPath() {
  if (process.env.EXPOSED_USER_DATA) {
    return process.env.EXPOSED_USER_DATA;
  }
  if (electronApp && typeof electronApp.getPath === 'function') {
    return electronApp.getPath('userData');
  }
  return process.cwd();
}

function getConversationsDir() {
  return path.join(getUserDataPath(), CONVERSATIONS_DIR);
}

function ensureConversationsDir() {
  fs.mkdirSync(getConversationsDir(), { recursive: true });
}

function getConversationPath(id) {
  return path.join(getConversationsDir(), id + '.json');
}

/**
 * 校验 conversationId，防止路径穿越。
 * @param {string} id
 * @returns {boolean}
 */
function isValidId(id) {
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length < 128 &&
    /^[a-zA-Z0-9_-]+$/.test(id)
  );
}

function readConversation(id) {
  if (!isValidId(id)) return null;
  let raw;
  try {
    raw = fs.readFileSync(getConversationPath(id), 'utf8');
  } catch (_e) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (_e) {
    return null;
  }
}

function writeConversation(conversation) {
  ensureConversationsDir();
  const filePath = getConversationPath(conversation.id);
  const data = JSON.stringify(conversation, null, 2);
  fs.writeFileSync(filePath, data, 'utf8');
}

function deleteConversationFile(id) {
  if (!isValidId(id)) return;
  try {
    fs.unlinkSync(getConversationPath(id));
  } catch (_e) {
    // 文件不存在视为已删除
  }
}

function listConversations() {
  const dir = getConversationsDir();
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch (_e) {
    return [];
  }
  const items = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const id = entry.slice(0, -5);
    if (!isValidId(id)) continue;
    const conv = readConversation(id);
    if (!conv) continue;
    items.push({
      id: conv.id,
      title: conv.title || '',
      createdAt: conv.createdAt || 0,
      updatedAt: conv.updatedAt || 0,
    });
  }
  items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return items;
}

/**
 * 取第一条用户消息前若干字符作为标题。
 * @param {string} text
 * @returns {string}
 */
function makeTitle(text) {
  if (!text) return '新对话';
  const trimmed = String(text).trim().replace(/\s+/g, ' ');
  if (trimmed.length <= TITLE_MAX_LEN) return trimmed;
  return trimmed.slice(0, TITLE_MAX_LEN) + '…';
}

function registerChatHandlers({ getMainWindow }) {
  ipcMain.handle(IPC_CHANNELS.CHAT_SEND, async (event, data) => {
    try {
      const payload = data && typeof data === 'object' ? data : {};
      const messages = Array.isArray(payload.messages) ? payload.messages : [];
      const model =
        typeof payload.model === 'string' && payload.model
          ? payload.model
          : 'deepseek-chat';
      const context = payload.context || null;
      const conversationId =
        typeof payload.conversationId === 'string' ? payload.conversationId : null;

      if (messages.length === 0) {
        return {
          ok: false,
          error: 'CHAT_NO_MESSAGES',
          message: 'no messages provided',
        };
      }

      const requestId = crypto.randomUUID();
      const settings = loadSettings();
      const effective = getEffectiveAiConfig(settings);
      const aiConfig = { ...effective.ai, model };

      // 加载或创建对话
      let conversation = null;
      if (conversationId && isValidId(conversationId)) {
        conversation = readConversation(conversationId);
      }
      if (!conversation) {
        const firstUser = messages.find((m) => m.role === 'user');
        const now = Date.now();
        conversation = {
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          title: makeTitle(firstUser ? firstUser.content : ''),
          model,
          context,
          messages: [],
        };
      }

      // 渲染端发送完整消息列表；以对话文件为权威存储，追加最后一条用户消息。
      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      if (lastUserMsg) {
        const stored = conversation.messages;
        const lastStored = stored[stored.length - 1];
        const isDup =
          lastStored &&
          lastStored.role === 'user' &&
          lastStored.content === lastUserMsg.content;
        if (!isDup) {
          conversation.messages.push({
            role: 'user',
            content: lastUserMsg.content,
            timestamp: Date.now(),
          });
        }
      }

      // 发往 API 的消息（剥离 timestamp，仅保留 role/content）。
      const apiMessages = conversation.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      // 优先发往触发本次请求的 sender，否则回退到主窗口。
      const sender = event && event.sender;
      const send = (channel, ...args) => {
        const win = getMainWindow && getMainWindow();
        const target =
          sender && !sender.isDestroyed()
            ? sender
            : win && !win.isDestroyed()
            ? win.webContents
            : null;
        if (target) target.send(channel, ...args);
      };

      // 流式收集助手回复，结束时落盘。
      let assistantBuffer = '';
      streamChat({
        messages: apiMessages,
        config: aiConfig,
        onToken(token) {
          assistantBuffer += token;
          send(IPC_CHANNELS.CHAT_TOKEN, token);
        },
        onDone() {
          conversation.messages.push({
            role: 'assistant',
            content: assistantBuffer,
            timestamp: Date.now(),
          });
          conversation.updatedAt = Date.now();
          try {
            writeConversation(conversation);
          } catch (e) {
            // 持久化失败不影响已推送到渲染端的 token
          }
          send(IPC_CHANNELS.CHAT_DONE, {
            requestId,
            conversationId: conversation.id,
          });
        },
        onError(error, extra) {
          const message =
            error && error.message ? error.message : 'unknown_error';
          send(IPC_CHANNELS.CHAT_ERROR, {
            requestId,
            conversationId: conversation.id,
            message,
            statusCode: extra && extra.statusCode,
          });
        },
      });

      return { ok: true, requestId, conversationId: conversation.id };
    } catch (err) {
      return {
        ok: false,
        error: 'CHAT_SEND_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.CHAT_HISTORY_LIST, async () => {
    try {
      const conversations = listConversations();
      return { ok: true, conversations };
    } catch (err) {
      return {
        ok: false,
        error: 'CHAT_HISTORY_LIST_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.CHAT_HISTORY_LOAD, async (_event, id) => {
    try {
      if (!isValidId(id)) {
        return {
          ok: false,
          error: 'CHAT_INVALID_ID',
          message: 'invalid conversation id',
        };
      }
      const conversation = readConversation(id);
      if (!conversation) {
        return {
          ok: false,
          error: 'CHAT_NOT_FOUND',
          message: 'conversation not found',
        };
      }
      return { ok: true, conversation };
    } catch (err) {
      return {
        ok: false,
        error: 'CHAT_HISTORY_LOAD_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.CHAT_HISTORY_DELETE, async (_event, id) => {
    try {
      if (!isValidId(id)) {
        return {
          ok: false,
          error: 'CHAT_INVALID_ID',
          message: 'invalid conversation id',
        };
      }
      deleteConversationFile(id);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: 'CHAT_HISTORY_DELETE_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });
}

module.exports = { registerChatHandlers };
