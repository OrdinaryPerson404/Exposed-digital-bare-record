'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getAppStartTime, setAppStartTime } = require('../main/utils/app-start-time');

test('getAppStartTime returns a finite number', () => {
  const t = getAppStartTime();
  assert.equal(typeof t, 'number');
  assert.ok(Number.isFinite(t));
});

test('setAppStartTime updates the value', () => {
  const original = getAppStartTime();
  const testTime = 1234567890;
  setAppStartTime(testTime);
  assert.equal(getAppStartTime(), testTime);
  setAppStartTime(original);
});

test('setAppStartTime ignores non-number input', () => {
  const original = getAppStartTime();
  setAppStartTime('not a number');
  assert.equal(getAppStartTime(), original);
  setAppStartTime(null);
  assert.equal(getAppStartTime(), original);
  setAppStartTime(undefined);
  assert.equal(getAppStartTime(), original);
  setAppStartTime(NaN);
  assert.equal(getAppStartTime(), original);
  setAppStartTime(Infinity);
  assert.equal(getAppStartTime(), original);
});

test('setAppStartTime ignores non-finite numbers', () => {
  const original = getAppStartTime();
  setAppStartTime(Number.POSITIVE_INFINITY);
  assert.equal(getAppStartTime(), original);
});

test('setAppStartTime accepts reasonable timestamp', () => {
  const now = Date.now();
  setAppStartTime(now);
  assert.equal(getAppStartTime(), now);
});
