'use strict';

/**
 * 用户设置的持久化层。
 * 读写 {userData}/settings.json，使用原子写入（先写 tmp，再 rename）。
 *
 * 测试可通过设置 process.env.EXPOSED_USER_DATA 覆盖 userData 路径，
 * 以便在 Electron 之外运行（单元测试环境无 app.getPath）。
 */

const fs = require('fs');
const path = require('path');

const SETTINGS_FILE = 'settings.json';
const SETTINGS_TMP_FILE = 'settings.json.tmp';

let electronApp = null;
try {
  // 在测试环境（非 Electron）下 require('electron') 会返回空对象或抛错，
  // 这里惰性获取 app，使其仅在运行时被访问。
  electronApp = require('electron').app;
} catch (_e) {
  electronApp = null;
}

/**
 * 返回当前应使用的 userData 目录。
 * 优先级：process.env.EXPOSED_USER_DATA > electron app.getPath('userData')。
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
 * 返回默认设置对象。
 * @returns {Settings}
 */
function getDefaultSettings() {
  return {
    ai: {
      provider: 'deepseek',
      apiKey: '',
      baseUrl: '',
      model: 'deepseek-chat',
    },
    image: {
      provider: 'deepseek',
      apiKey: '',
      baseUrl: '',
      model: 'deepseek-chat',
    },
  };
}

/**
 * 返回 settings.json 的完整路径。
 * @returns {string}
 */
function getSettingsFilePath() {
  return path.join(getUserDataPath(), SETTINGS_FILE);
}

/**
 * 将用户提供的（部分）设置与默认值合并，确保新字段始终存在。
 * @param {Partial<Settings>} [partial]
 * @returns {Settings}
 */
function mergeWithDefaults(partial) {
  const defaults = getDefaultSettings();
  if (!partial || typeof partial !== 'object') {
    return defaults;
  }
  const ai = {
    ...defaults.ai,
    ...(partial.ai && typeof partial.ai === 'object' ? partial.ai : {}),
  };
  const image = {
    ...defaults.image,
    ...(partial.image && typeof partial.image === 'object' ? partial.image : {}),
  };
  return { ai, image };
}

/**
 * 读取设置；文件不存在或损坏时返回默认值。
 * @returns {Settings}
 */
function loadSettings() {
  const filePath = getSettingsFilePath();
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (_e) {
    return getDefaultSettings();
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (_e) {
    // 损坏的 JSON 视为缺失，返回默认值。
    return getDefaultSettings();
  }
  return mergeWithDefaults(parsed);
}

/**
 * 原子写入设置：先写 settings.json.tmp，再 rename 到 settings.json。
 * @param {Partial<Settings>} settings
 * @returns {Settings} 合并默认值后的最终设置
 */
function saveSettings(settings) {
  const merged = mergeWithDefaults(settings);
  const dir = getUserDataPath();
  fs.mkdirSync(dir, { recursive: true });
  const finalPath = path.join(dir, SETTINGS_FILE);
  const tmpPath = path.join(dir, SETTINGS_TMP_FILE);
  const data = JSON.stringify(merged, null, 2);
  fs.writeFileSync(tmpPath, data, 'utf8');
  fs.renameSync(tmpPath, finalPath);
  return merged;
}

/**
 * 返回生效的 AI 配置（文本 AI 与图像 AI）。
 * 当 image 的 apiKey 或 baseUrl 为空时，回退使用 ai 的对应值。
 * @param {Settings} [settings]
 * @returns {{ ai: AiConfig, image: AiConfig }}
 */
function getEffectiveAiConfig(settings) {
  const base = settings && typeof settings === 'object' ? settings : loadSettings();
  const merged = mergeWithDefaults(base);
  const aiConfig = merged.ai;
  const imageConfig = { ...merged.image };
  if (!imageConfig.apiKey) {
    imageConfig.apiKey = aiConfig.apiKey;
  }
  if (!imageConfig.baseUrl) {
    imageConfig.baseUrl = aiConfig.baseUrl;
  }
  return { ai: aiConfig, image: imageConfig };
}

module.exports = {
  getDefaultSettings,
  loadSettings,
  saveSettings,
  getEffectiveAiConfig,
};
