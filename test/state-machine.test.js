'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { StateMachine, TRANSITIONS } = require('../main/state-machine');
const { APP_STATE } = require('../shared/types');

test('initial state defaults to INIT', () => {
  const sm = new StateMachine();
  assert.equal(sm.current, APP_STATE.INIT);
});

test('canTransition returns true for allowed transitions', () => {
  const sm = new StateMachine();
  assert.equal(sm.canTransition(APP_STATE.PRIVACY_ACK), true);
  assert.equal(sm.canTransition(APP_STATE.SCANNING), false);
});

test('transition moves to allowed state', () => {
  const sm = new StateMachine();
  sm.transition(APP_STATE.PRIVACY_ACK);
  assert.equal(sm.current, APP_STATE.PRIVACY_ACK);
});

test('transition throws on disallowed state', () => {
  const sm = new StateMachine();
  assert.throws(() => sm.transition(APP_STATE.READY), /不允许的状态迁移/);
});

test('full happy-path transition chain', () => {
  const sm = new StateMachine();
  sm.transition(APP_STATE.PRIVACY_ACK);
  sm.transition(APP_STATE.SCANNING);
  sm.transition(APP_STATE.COLLECTING);
  sm.transition(APP_STATE.REVEALING);
  sm.transition(APP_STATE.READY);
  sm.transition(APP_STATE.REPORT_LOCAL);
  sm.transition(APP_STATE.DONE);
  assert.equal(sm.current, APP_STATE.DONE);
});

test('AI report path is also valid', () => {
  const sm = new StateMachine();
  sm.transition(APP_STATE.PRIVACY_ACK);
  sm.transition(APP_STATE.SCANNING);
  sm.transition(APP_STATE.COLLECTING);
  sm.transition(APP_STATE.REVEALING);
  sm.transition(APP_STATE.READY);
  sm.transition(APP_STATE.REPORT_AI_GENERATING);
  sm.transition(APP_STATE.DONE);
  assert.equal(sm.current, APP_STATE.DONE);
});

test('DONE state has no outgoing transitions', () => {
  const sm = new StateMachine(APP_STATE.DONE);
  assert.equal(sm.canTransition(APP_STATE.INIT), false);
  assert.equal(sm.canTransition(APP_STATE.READY), false);
});

test('onEnter listener receives from and to', () => {
  const sm = new StateMachine();
  const calls = [];
  sm.onEnter((evt) => calls.push(evt));
  sm.transition(APP_STATE.PRIVACY_ACK);
  assert.deepEqual(calls, [{ from: APP_STATE.INIT, to: APP_STATE.PRIVACY_ACK }]);
});

test('onEnter returns unsubscribe function', () => {
  const sm = new StateMachine();
  const calls = [];
  const off = sm.onEnter((evt) => calls.push(evt));
  sm.transition(APP_STATE.PRIVACY_ACK);
  off();
  sm.transition(APP_STATE.SCANNING);
  assert.equal(calls.length, 1);
});

test('listener exception does not break state machine and is logged', () => {
  const sm = new StateMachine();
  const errors = [];
  const origError = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  sm.onEnter(() => { throw new Error('listener boom'); });
  sm.transition(APP_STATE.PRIVACY_ACK);
  console.error = origError;
  assert.equal(sm.current, APP_STATE.PRIVACY_ACK);
  assert.ok(errors.some((e) => e.includes('listener boom')), 'error should be logged');
  assert.ok(errors.some((e) => e.includes('state-machine')), 'error should be tagged');
});

test('multiple listeners all fire even if one throws', () => {
  const sm = new StateMachine();
  const calls = [];
  const origError = console.error;
  console.error = () => {};
  sm.onEnter(() => calls.push('a'));
  sm.onEnter(() => { throw new Error('boom'); });
  sm.onEnter(() => calls.push('c'));
  sm.transition(APP_STATE.PRIVACY_ACK);
  console.error = origError;
  assert.deepEqual(calls, ['a', 'c']);
});

test('TRANSITIONS table covers all states', () => {
  for (const state of Object.values(APP_STATE)) {
    assert.ok(Object.prototype.hasOwnProperty.call(TRANSITIONS, state), `state ${state} missing from TRANSITIONS`);
  }
});
