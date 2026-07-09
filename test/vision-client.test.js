'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { streamVision } = require('../main/ai/vision-client');

/**
 * 创建一个唯一的临时 userData 目录并写入 EXPOSED_USER_DATA 环境变量，
 * 使 settings-store 返回默认值（空 apiKey），从而让 vision-client 走
 * "未配置" 分支而不触碰网络层。
 * @returns {string} 创建的目录绝对路径
 */
function makeTempUserDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exposed-vision-'));
  process.env.EXPOSED_USER_DATA = dir;
  return dir;
}

/**
 * 清理临时目录及环境变量。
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

test('streamVision with missing imageBase64 invokes onError with VISION_NO_IMAGE', () => {
  let capturedError = null;
  const result = streamVision({
    mimeType: 'image/png',
    prompt: 'x',
    onError(err) {
      capturedError = err;
    },
  });
  assert.ok(capturedError instanceof Error, 'onError should fire synchronously');
  assert.equal(capturedError.message, 'VISION_NO_IMAGE');
  assert.equal(typeof result.abort, 'function');
});

test('streamVision with missing mimeType invokes onError with VISION_NO_MIME', () => {
  let capturedError = null;
  const result = streamVision({
    imageBase64: 'abc',
    prompt: 'x',
    onError(err) {
      capturedError = err;
    },
  });
  assert.ok(capturedError instanceof Error, 'onError should fire synchronously');
  assert.equal(capturedError.message, 'VISION_NO_MIME');
  assert.equal(typeof result.abort, 'function');
});

test('streamVision with valid image but no apiKey configured invokes onError with VISION_NOT_CONFIGURED', () => {
  const dir = makeTempUserDataDir();
  try {
    // 该目录下无 settings.json -> getEffectiveAiConfig 返回默认值，apiKey 为空。
    let capturedError = null;
    const result = streamVision({
      imageBase64: 'abc',
      mimeType: 'image/png',
      onError(err) {
        capturedError = err;
      },
    });
    assert.ok(capturedError instanceof Error, 'onError should fire synchronously');
    assert.equal(capturedError.message, 'VISION_NOT_CONFIGURED');
    assert.equal(typeof result.abort, 'function');
  } finally {
    cleanupUserDataDir(dir);
  }
});

test('streamVision returns an object with an abort function', () => {
  // 任意错误路径均返回 { abort(){} }，这里复用缺图路径验证。
  const result = streamVision({
    mimeType: 'image/png',
    onError() {},
  });
  assert.ok(result && typeof result === 'object', 'should return an object');
  assert.equal(typeof result.abort, 'function');
});
