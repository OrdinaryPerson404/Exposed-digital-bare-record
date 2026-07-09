'use strict';

/**
 * 图片分析的 IPC 处理器。
 *
 * 注册 IMAGE_ANALYZE 通道：
 *  - 渲染进程传入 { imageBase64, mimeType, prompt }
 *  - 主进程立即返回 { ok: true, requestId }，并启动流式分析
 *  - 通过 IMAGE_TOKEN / IMAGE_DONE / IMAGE_ERROR 通道把进度推回渲染进程
 *
 * 推送目标选择与 ipc-handlers.js 一致：优先使用 event.sender（发起请求的
 * 窗口），其被销毁时回退到 getMainWindow()。
 */

const { ipcMain } = require('electron');
const crypto = require('crypto');
const { IPC_CHANNELS } = require('../shared/types');
const { streamVision } = require('./ai/vision-client');
const { buildImagePrompt } = require('./ai/image-prompt-builder');

function registerImageHandlers({ getMainWindow }) {
  ipcMain.handle(IPC_CHANNELS.IMAGE_ANALYZE, async (event, data) => {
    const payload = data && typeof data === 'object' ? data : {};

    // 入参校验——给出明确错误码而不是让网络层报模糊错。
    if (!payload.imageBase64 || typeof payload.imageBase64 !== 'string') {
      return { ok: false, error: 'VISION_NO_IMAGE', message: '缺少图片数据' };
    }
    if (!payload.mimeType || typeof payload.mimeType !== 'string') {
      return { ok: false, error: 'VISION_NO_MIME', message: '缺少图片 MIME 类型' };
    }
    // prompt 可选：渲染进程不传时使用主进程内置的图片分析提示词，
    // 保证提示词的事实源在 main/ai/image-prompt-builder.js。
    const prompt =
      typeof payload.prompt === 'string' && payload.prompt.trim().length > 0
        ? payload.prompt
        : buildImagePrompt();

    const requestId = crypto.randomUUID();

    const sender = event && event.sender;
    function send(channel, ...args) {
      const win = getMainWindow && getMainWindow();
      const target =
        sender && !sender.isDestroyed()
          ? sender
          : win && !win.isDestroyed()
            ? win.webContents
            : null;
      if (target) target.send(channel, ...args);
    }

    streamVision({
      imageBase64: payload.imageBase64,
      mimeType: payload.mimeType,
      prompt: payload.prompt,
      onToken(content) {
        send(IPC_CHANNELS.IMAGE_TOKEN, content);
      },
      onDone() {
        send(IPC_CHANNELS.IMAGE_DONE, { requestId });
      },
      onError(error, extra) {
        const message = error && error.message ? error.message : 'unknown_error';
        send(IPC_CHANNELS.IMAGE_ERROR, { requestId, message, extra: extra || {} });
      },
    });

    return { ok: true, requestId };
  });
}

module.exports = { registerImageHandlers };
