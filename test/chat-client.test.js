'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { streamChat, buildPromptFromMessages } = require('../main/ai/chat-client');

test('buildPromptFromMessages returns empty string for empty array', () => {
  assert.equal(buildPromptFromMessages([]), '');
});

test('buildPromptFromMessages returns empty string for non-array', () => {
  assert.equal(buildPromptFromMessages(null), '');
});

test('buildPromptFromMessages formats user message with User prefix', () => {
  const result = buildPromptFromMessages([{ role: 'user', content: 'hello' }]);
  assert.equal(result, 'User: hello');
});

test('buildPromptFromMessages formats assistant message with Assistant prefix', () => {
  const result = buildPromptFromMessages([{ role: 'assistant', content: 'hi' }]);
  assert.equal(result, 'Assistant: hi');
});

test('buildPromptFromMessages joins multiple messages with newline', () => {
  const result = buildPromptFromMessages([
    { role: 'user', content: 'q' },
    { role: 'assistant', content: 'a' },
  ]);
  assert.equal(result, 'User: q\nAssistant: a');
});

test('buildPromptFromMessages treats unknown role as User', () => {
  const result = buildPromptFromMessages([{ role: 'system', content: 's' }]);
  assert.equal(result, 'User: s');
});

test('buildPromptFromMessages handles missing content gracefully', () => {
  const result = buildPromptFromMessages([{ role: 'user' }]);
  assert.equal(result, 'User: ');
});

test('streamChat with empty messages and no apiKey invokes onError with CHAT_NO_MESSAGES', () => {
  let capturedError = null;
  let capturedExtra = null;
  const result = streamChat({
    messages: [],
    config: {},
    onError(err, extra) {
      capturedError = err;
      capturedExtra = extra;
    },
  });
  assert.ok(capturedError instanceof Error, 'onError should fire synchronously');
  assert.equal(capturedError.message, 'CHAT_NO_MESSAGES');
  assert.ok(capturedExtra, 'extra object should be passed');
  // 返回值应为带 abort 的对象，且不应进入网络路径。
  assert.equal(typeof result.abort, 'function');
});

test('streamChat returns an object with an abort function', () => {
  const result = streamChat({ messages: [], config: {} });
  assert.ok(result && typeof result === 'object', 'should return an object');
  assert.equal(typeof result.abort, 'function');
});
