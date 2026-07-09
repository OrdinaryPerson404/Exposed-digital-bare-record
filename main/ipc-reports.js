'use strict';

/**
 * 报告持久化的 IPC 处理器。
 * 注册 REPORT_SAVE / REPORT_LIST / REPORT_LOAD / REPORT_DELETE 四个通道。
 *
 * 报告以单文件形式存放在 {userData}/reports/{id}.json，一份报告一个文件。
 * 测试可通过 process.env.EXPOSED_USER_DATA 覆盖 userData 路径，
 * 与 settings-store.js 保持一致（在非 Electron 环境下也可定位目录）。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { IPC_CHANNELS } = require('../shared/types');

const REPORTS_DIR = 'reports';

// 在测试环境（非 Electron）下 require('electron') 可能返回空对象或抛错，
// 这里惰性获取 app / ipcMain，使其仅在运行时被访问。
let electronApp = null;
let electronIpcMain = null;
try {
  const electron = require('electron'); // eslint-disable-line global-require
  electronApp = electron.app || null;
  electronIpcMain = electron.ipcMain || null;
} catch (_e) {
  electronApp = null;
  electronIpcMain = null;
}

/**
 * 返回当前应使用的 userData 目录。
 * 优先级：process.env.EXPOSED_USER_DATA > electron app.getPath('userData') > process.cwd()。
 * @returns {string}
 */
function getUserDataPath() {
  if (process.env.EXPOSED_USER_DATA) {
    return process.env.EXPOSED_USER_DATA;
  }
  if (electronApp && typeof electronApp.getPath === 'function') {
    return electronApp.getPath('userData');
  }
  // 兜底：无法获取到 userData 时退回当前工作目录。
  return process.cwd();
}

/**
 * 返回 reports 目录的完整路径，并确保目录存在。
 * @returns {string}
 */
function ensureReportsDir() {
  const dir = path.join(getUserDataPath(), REPORTS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * 返回单个报告文件的完整路径。调用方需先校验 id 合法。
 * @param {string} id
 * @returns {string}
 */
function getReportFilePath(id) {
  return path.join(ensureReportsDir(), id + '.json');
}

/**
 * 校验报告 id，避免路径穿越。crypto.randomUUID 生成的是 hex + 连字符，
 * 这里放宽到字母数字与连字符/下划线，便于导入外部报告。
 * @param {string} id
 * @returns {boolean}
 */
function isValidId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

function registerReportsHandlers() {
  if (!electronIpcMain) {
    // 非 Electron 环境（如纯 Node 测试），无通道可注册。
    return;
  }

  electronIpcMain.handle(IPC_CHANNELS.REPORT_SAVE, async (_event, data) => {
    try {
      const id = crypto.randomUUID();
      const createdAt = Date.now();
      const report = {
        id,
        createdAt,
        source: (data && data.source) || 'local',
        markdown: (data && data.markdown) || '',
        score: Number(data && data.score) || 0,
        radar: (data && data.radar) || null,
        radarMax: (data && data.radarMax) || null,
        topRisks: (data && data.topRisks) || null,
        hitRules: (data && data.hitRules) || null,
        suggestions: (data && data.suggestions) || null,
        level: (data && data.level) || '',
        color: (data && data.color) || '',
      };
      const filePath = getReportFilePath(id);
      fs.writeFileSync(filePath, JSON.stringify(report, null, 2), 'utf8');
      return { ok: true, id, createdAt };
    } catch (err) {
      return {
        ok: false,
        error: 'REPORT_SAVE_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });

  electronIpcMain.handle(IPC_CHANNELS.REPORT_LIST, async () => {
    try {
      let dir;
      try {
        dir = ensureReportsDir();
      } catch (_e) {
        return { ok: true, reports: [] };
      }
      let files = [];
      try {
        files = fs.readdirSync(dir);
      } catch (_e) {
        files = [];
      }
      const reports = [];
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const filePath = path.join(dir, file);
        let parsed;
        try {
          parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (_e) {
          // 损坏的报告文件跳过，不影响列表。
          continue;
        }
        if (!parsed || !parsed.id) continue;
        reports.push({
          id: parsed.id,
          createdAt: Number(parsed.createdAt) || 0,
          source: parsed.source || 'local',
          score: Number(parsed.score) || 0,
          level: parsed.level || '',
        });
      }
      // 新的在前
      reports.sort((a, b) => b.createdAt - a.createdAt);
      return { ok: true, reports };
    } catch (err) {
      return {
        ok: false,
        error: 'REPORT_LIST_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });

  electronIpcMain.handle(IPC_CHANNELS.REPORT_LOAD, async (_event, id) => {
    try {
      if (!isValidId(id)) {
        return { ok: false, error: 'REPORT_NO_RESULT', message: 'invalid report id' };
      }
      const filePath = getReportFilePath(id);
      let raw;
      try {
        raw = fs.readFileSync(filePath, 'utf8');
      } catch (_e) {
        return { ok: false, error: 'REPORT_NO_RESULT', message: 'report not found' };
      }
      let report;
      try {
        report = JSON.parse(raw);
      } catch (_e) {
        return { ok: false, error: 'REPORT_NO_RESULT', message: 'report corrupted' };
      }
      return { ok: true, report };
    } catch (err) {
      return {
        ok: false,
        error: 'REPORT_LOAD_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });

  electronIpcMain.handle(IPC_CHANNELS.REPORT_DELETE, async (_event, id) => {
    try {
      if (!isValidId(id)) {
        return { ok: false, error: 'REPORT_DELETE_FAILED', message: 'invalid report id' };
      }
      const filePath = getReportFilePath(id);
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        // 文件不存在视为已删除，幂等返回成功。
        if (!err || err.code !== 'ENOENT') {
          throw err;
        }
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: 'REPORT_DELETE_FAILED',
        message: String(err && err.message ? err.message : err),
      };
    }
  });
}

module.exports = { registerReportsHandlers };
