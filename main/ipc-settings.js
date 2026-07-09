'use strict';

/**
 * 设置相关的 IPC 处理器。
 * 注册 SETTINGS_GET / SETTINGS_SET 两个通道。
 */

const { ipcMain } = require('electron');
const { IPC_CHANNELS } = require('../shared/types');
const { loadSettings, saveSettings } = require('./settings-store');

function registerSettingsHandlers() {
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, async () => {
    try {
      const settings = loadSettings();
      return { ok: true, settings };
    } catch (err) {
      return { ok: false, error: 'SETTINGS_LOAD_FAILED', message: String(err && err.message ? err.message : err) };
    }
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_SET, async (_event, settings) => {
    try {
      const saved = saveSettings(settings);
      return { ok: true, settings: saved };
    } catch (err) {
      return { ok: false, error: 'SETTINGS_SAVE_FAILED', message: String(err && err.message ? err.message : err) };
    }
  });
}

module.exports = { registerSettingsHandlers };
