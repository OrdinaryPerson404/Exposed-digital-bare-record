'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// 在加载被测模块前为其准备一个独立的 userData 目录。
// settings-store.js 会在调用时读取 process.env.EXPOSED_USER_DATA。
const {
  getDefaultSettings,
  loadSettings,
  saveSettings,
  getEffectiveAiConfig,
} = require('../main/settings-store');

/**
 * 创建一个唯一的临时 userData 目录并写入 EXPOSED_USER_DATA 环境变量。
 * @returns {string} 创建的目录绝对路径
 */
function makeTempUserDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exposed-settings-'));
  process.env.EXPOSED_USER_DATA = dir;
  return dir;
}

/**
 * 清理临时目录及可能残留的 tmp 文件，并删除环境变量。
 * @param {string} dir
 */
function cleanupUserDataDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_e) {
    /* 忽略清理失败 */
  }
  delete process.env.EXPOSED_USER_DATA;
}

test('getDefaultSettings returns expected structure', () => {
  const defaults = getDefaultSettings();
  assert.ok(defaults.ai, 'ai config should exist');
  assert.ok(defaults.image, 'image config should exist');
  assert.equal(defaults.ai.provider, 'deepseek');
  assert.equal(defaults.ai.apiKey, '');
  assert.equal(defaults.ai.baseUrl, '');
  assert.equal(defaults.ai.model, 'deepseek-chat');
  assert.equal(defaults.image.provider, 'deepseek');
  assert.equal(defaults.image.apiKey, '');
  assert.equal(defaults.image.baseUrl, '');
  assert.equal(defaults.image.model, 'deepseek-chat');
});

test('getDefaultSettings returns a fresh object each call', () => {
  const a = getDefaultSettings();
  const b = getDefaultSettings();
  a.ai.apiKey = 'mutated';
  assert.equal(b.ai.apiKey, '', 'mutation should not leak across calls');
});

test('loadSettings returns defaults when no file exists', () => {
  const dir = makeTempUserDataDir();
  try {
    const settings = loadSettings();
    assert.equal(settings.ai.provider, 'deepseek');
    assert.equal(settings.ai.apiKey, '');
    assert.equal(settings.image.model, 'deepseek-chat');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('loadSettings returns defaults when file is corrupt', () => {
  const dir = makeTempUserDataDir();
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), '{ not valid json }', 'utf8');
    const settings = loadSettings();
    assert.equal(settings.ai.provider, 'deepseek');
    assert.equal(settings.ai.apiKey, '');
    assert.equal(settings.image.model, 'deepseek-chat');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('saveSettings writes and loadSettings reads back', () => {
  const dir = makeTempUserDataDir();
  try {
    const input = {
      ai: { provider: 'openai', apiKey: 'sk-text', baseUrl: 'https://api.openai.com', model: 'gpt-4o' },
      image: { provider: 'custom', apiKey: 'sk-img', baseUrl: 'https://img.example.com', model: 'img-model' },
    };
    const saved = saveSettings(input);
    assert.equal(saved.ai.apiKey, 'sk-text');
    assert.equal(saved.image.model, 'img-model');

    const loaded = loadSettings();
    assert.equal(loaded.ai.provider, 'openai');
    assert.equal(loaded.ai.apiKey, 'sk-text');
    assert.equal(loaded.ai.baseUrl, 'https://api.openai.com');
    assert.equal(loaded.image.provider, 'custom');
    assert.equal(loaded.image.apiKey, 'sk-img');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('saveSettings uses atomic write (no tmp file left behind)', () => {
  const dir = makeTempUserDataDir();
  try {
    saveSettings({ ai: { apiKey: 'k' } });
    const tmpPath = path.join(dir, 'settings.json.tmp');
    const finalPath = path.join(dir, 'settings.json');
    assert.ok(fs.existsSync(finalPath), 'final settings.json should exist');
    assert.ok(!fs.existsSync(tmpPath), 'tmp file should have been renamed away');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('saveSettings merges with defaults', () => {
  const dir = makeTempUserDataDir();
  try {
    // 仅保存部分字段，其余应由默认值补齐。
    const saved = saveSettings({
      ai: { apiKey: 'only-key', provider: 'custom' },
    });
    assert.equal(saved.ai.apiKey, 'only-key');
    assert.equal(saved.ai.provider, 'custom');
    // 缺失字段回填默认值。
    assert.equal(saved.ai.baseUrl, '');
    assert.equal(saved.ai.model, 'deepseek-chat');
    // image 段整体缺失，应回退为完整默认值。
    assert.equal(saved.image.provider, 'deepseek');
    assert.equal(saved.image.model, 'deepseek-chat');

    const loaded = loadSettings();
    assert.equal(loaded.ai.model, 'deepseek-chat');
    assert.equal(loaded.image.provider, 'deepseek');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('saveSettings handles null/undefined input by returning defaults', () => {
  const dir = makeTempUserDataDir();
  try {
    const saved = saveSettings(null);
    assert.equal(saved.ai.provider, 'deepseek');
    assert.equal(saved.image.model, 'deepseek-chat');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('getEffectiveAiConfig falls back to ai config for image', () => {
  const settings = {
    ai: { provider: 'deepseek', apiKey: 'shared-key', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
    image: { provider: 'deepseek', apiKey: '', baseUrl: '', model: 'deepseek-chat' },
  };
  const effective = getEffectiveAiConfig(settings);
  assert.equal(effective.ai.apiKey, 'shared-key');
  assert.equal(effective.ai.baseUrl, 'https://api.deepseek.com');
  // image 的空字段回退到 ai 的值。
  assert.equal(effective.image.apiKey, 'shared-key');
  assert.equal(effective.image.baseUrl, 'https://api.deepseek.com');
});

test('getEffectiveAiConfig preserves image-specific config when set', () => {
  const settings = {
    ai: { provider: 'openai', apiKey: 'text-key', baseUrl: 'https://api.openai.com', model: 'gpt-4o' },
    image: { provider: 'custom', apiKey: 'image-key', baseUrl: 'https://img.example.com', model: 'img-model' },
  };
  const effective = getEffectiveAiConfig(settings);
  assert.equal(effective.image.apiKey, 'image-key');
  assert.equal(effective.image.baseUrl, 'https://img.example.com');
  assert.equal(effective.image.model, 'img-model');
});

test('getEffectiveAiConfig loads settings when none provided', () => {
  const dir = makeTempUserDataDir();
  try {
    saveSettings({
      ai: { apiKey: 'persisted-key' },
    });
    const effective = getEffectiveAiConfig();
    assert.equal(effective.ai.apiKey, 'persisted-key');
    // image apiKey 为空 -> 回退到 ai。
    assert.equal(effective.image.apiKey, 'persisted-key');
  } finally {
    cleanupUserDataDir(dir);
  }
});
