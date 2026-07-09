'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  SENSITIVITY,
  CATEGORY,
  REPORT_MODE,
  APP_STATE,
  IPC_CHANNELS,
  createDataPoint,
} = require('../shared/types');

test('SENSITIVITY has low/medium/high values', () => {
  assert.equal(SENSITIVITY.LOW, 'low');
  assert.equal(SENSITIVITY.MEDIUM, 'medium');
  assert.equal(SENSITIVITY.HIGH, 'high');
});

test('CATEGORY has all expected categories', () => {
  const expected = ['HARDWARE', 'OS', 'NETWORK', 'SOFTWARE', 'FILESYSTEM', 'PROCESSES', 'ENV', 'DEVTOOLS', 'BEHAVIOR', 'ADVANCED'];
  for (const key of expected) {
    assert.ok(CATEGORY[key], `CATEGORY.${key} should exist`);
  }
});

test('APP_STATE has all expected states', () => {
  const expected = ['INIT', 'PRIVACY_ACK', 'SCANNING', 'COLLECTING', 'REVEALING', 'READY', 'REPORT_LOCAL', 'REPORT_AI_GENERATING', 'DONE'];
  for (const key of expected) {
    assert.ok(APP_STATE[key], `APP_STATE.${key} should exist`);
  }
});

test('createDataPoint fills required fields', () => {
  const p = createDataPoint({
    id: 'test.id',
    category: CATEGORY.HARDWARE,
    label: 'Test',
    value: 'val',
  });
  assert.equal(p.id, 'test.id');
  assert.equal(p.category, CATEGORY.HARDWARE);
  assert.equal(p.label, 'Test');
  assert.equal(p.value, 'val');
});

test('createDataPoint defaults displayValue to String(value)', () => {
  const p = createDataPoint({
    id: 'test.id',
    category: CATEGORY.HARDWARE,
    label: 'Test',
    value: 42,
  });
  assert.equal(p.displayValue, '42');
});

test('createDataPoint preserves explicit displayValue', () => {
  const p = createDataPoint({
    id: 'test.id',
    category: CATEGORY.HARDWARE,
    label: 'Test',
    value: 42,
    displayValue: '42 GB',
  });
  assert.equal(p.displayValue, '42 GB');
});

test('createDataPoint defaults sensitivity to LOW', () => {
  const p = createDataPoint({
    id: 'test.id',
    category: CATEGORY.HARDWARE,
    label: 'Test',
    value: 'val',
  });
  assert.equal(p.sensitivity, SENSITIVITY.LOW);
});

test('createDataPoint defaults sourceApi and explanation to empty string', () => {
  const p = createDataPoint({
    id: 'test.id',
    category: CATEGORY.HARDWARE,
    label: 'Test',
    value: 'val',
  });
  assert.equal(p.sourceApi, '');
  assert.equal(p.explanation, '');
});

test('createDataPoint handles null value', () => {
  const p = createDataPoint({
    id: 'test.id',
    category: CATEGORY.HARDWARE,
    label: 'Test',
    value: null,
  });
  assert.equal(p.value, null);
  assert.equal(p.displayValue, '');
});

test('IPC_CHANNELS includes BEHAVIOR_UPDATE', () => {
  assert.ok(IPC_CHANNELS.BEHAVIOR_UPDATE);
  assert.equal(IPC_CHANNELS.BEHAVIOR_UPDATE, 'behavior:update');
});

test('IPC_CHANNELS includes all expected channels', () => {
  const expected = ['STATE_CHANGE', 'MODULE_COLLECTED', 'COLLECT_START', 'COLLECT_DONE', 'BEHAVIOR_UPDATE', 'GENERATE_LOCAL_REPORT', 'GENERATE_AI_REPORT', 'AI_TOKEN', 'AI_DONE', 'AI_ERROR', 'USER_ACTION', 'EXPORT_REPORT'];
  for (const key of expected) {
    assert.ok(IPC_CHANNELS[key], `IPC_CHANNELS.${key} should exist`);
  }
});
