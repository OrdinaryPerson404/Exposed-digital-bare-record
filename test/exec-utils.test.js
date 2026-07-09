'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildPowershell, escapePosixArg, isValidUsername } = require('../main/utils/exec');

test('buildPowershell wraps command with no-profile flags', () => {
  const cmd = buildPowershell('Get-Process');
  assert.ok(cmd.startsWith('powershell -NoProfile -NonInteractive -Command "'));
  assert.ok(cmd.endsWith('"'));
});

test('buildPowershell escapes embedded double quotes with backtick', () => {
  const cmd = buildPowershell('Write-Host "hello"');
  assert.ok(cmd.includes('`"hello`"'));
  assert.ok(!cmd.includes('"hello"'));
});

test('buildPowershell escapes multiple quotes', () => {
  const cmd = buildPowershell('Get-Item "a" | Set-Item "b"');
  const inner = cmd.match(/-Command "(.*)"$/)[1];
  assert.equal(inner, 'Get-Item `"a`" | Set-Item `"b`"');
});

test('escapePosixArg wraps value in single quotes', () => {
  assert.equal(escapePosixArg('hello'), "'hello'");
});

test('escapePosixArg escapes embedded single quotes', () => {
  const escaped = escapePosixArg("it's");
  assert.equal(escaped, "'it'\\''s'");
});

test('escapePosixArg handles empty string', () => {
  assert.equal(escapePosixArg(''), "''");
});

test('escapePosixArg handles special shell characters', () => {
  const escaped = escapePosixArg('$(rm -rf /)');
  assert.equal(escaped, "'$(rm -rf /)'");
});

test('isValidUsername accepts simple alphanumeric names', () => {
  assert.equal(isValidUsername('alice'), true);
  assert.equal(isValidUsername('bob123'), true);
  assert.equal(isValidUsername('dev._-'), true);
});

test('isValidUsername rejects shell metacharacters', () => {
  assert.equal(isValidUsername('alice; rm -rf /'), false);
  assert.equal(isValidUsername('$(whoami)'), false);
  assert.equal(isValidUsername('a|b'), false);
  assert.equal(isValidUsername('a&b'), false);
  assert.equal(isValidUsername('`whoami`'), false);
});

test('isValidUsername rejects non-string input', () => {
  assert.equal(isValidUsername(null), false);
  assert.equal(isValidUsername(undefined), false);
  assert.equal(isValidUsername(123), false);
  assert.equal(isValidUsername({}), false);
});

test('isValidUsername rejects empty string', () => {
  assert.equal(isValidUsername(''), false);
});

test('isValidUsername rejects names longer than 128 chars', () => {
  const long = 'a'.repeat(129);
  assert.equal(isValidUsername(long), false);
});

test('isValidUsername accepts names of exactly 128 chars', () => {
  const exact = 'a'.repeat(128);
  assert.equal(isValidUsername(exact), true);
});
