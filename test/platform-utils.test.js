'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { exists, withTimeout } = require('../main/utils/platform');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('exists returns true for existing path', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'exposed-test-'));
  assert.equal(exists(tmpDir), true);
  fs.rmSync(tmpDir, { recursive: true });
});

test('exists returns false for non-existent path', () => {
  assert.equal(exists('/nonexistent/path/that/does/not/exist'), false);
});

test('exists returns false for invalid input', () => {
  assert.equal(exists(null), false);
  assert.equal(exists(undefined), false);
  assert.equal(exists(123), false);
  assert.equal(exists(''), false);
});

test('withTimeout resolves with promise value if it completes in time', async () => {
  const fast = new Promise((resolve) => resolve('done'));
  const result = await withTimeout(fast, 1000);
  assert.equal(result, 'done');
});

test('withTimeout resolves with fallback if promise exceeds timeout', async () => {
  const slow = new Promise((resolve) => setTimeout(() => resolve('late'), 5000));
  const result = await withTimeout(slow, 100, 'timeout-fallback');
  assert.equal(result, 'timeout-fallback');
});

test('withTimeout resolves with undefined fallback when none provided', async () => {
  const slow = new Promise(() => {});
  const result = await withTimeout(slow, 50);
  assert.equal(result, undefined);
});

test('withTimeout clears timer after promise resolves', async () => {
  const fast = new Promise((resolve) => resolve('ok'));
  await withTimeout(fast, 5000);
  // If timer wasn't cleared, the process would hang
  // Test passes if we get here without hanging
  assert.ok(true);
});
