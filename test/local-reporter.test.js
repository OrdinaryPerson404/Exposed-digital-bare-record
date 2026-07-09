'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  generateReport,
  generateExportReport,
  evalRules,
  flattenValues,
  redactMarkdown,
  RULES,
  DIM_MAX,
} = require('../main/ai/local-reporter');

const DAY_SECONDS = 24 * 3600;
const GB_BYTES = 1024 * 1024 * 1024;

function makeResult(modules) {
  return { modules };
}

test('generateReport returns object with expected keys', () => {
  const r = generateReport({});
  assert.ok(typeof r === 'object');
  assert.ok('score' in r);
  assert.ok('level' in r);
  assert.ok('color' in r);
  assert.ok('radar' in r);
  assert.ok('topRisks' in r);
  assert.ok('hitRules' in r);
  assert.ok('suggestions' in r);
  assert.ok('markdown' in r);
});

test('empty result produces score 0 (excluding R-NET-06 which fires on missing proxy)', () => {
  const result = makeResult({
    network: [{ id: 'net.proxy', value: { http: null, https: null, noProxy: null } }],
  });
  const r = generateReport(result);
  assert.equal(r.score, 0);
});

test('score equals sum of hit rule weights (no baseline inflation)', () => {
  const result = makeResult({
    network: [
      { id: 'net.ip.public', value: '1.2.3.4' },
      { id: 'net.proxy', value: { http: null, https: null, noProxy: null } },
    ],
  });
  const r = generateReport(result);
  const rNet01 = RULES.find((rule) => rule.id === 'R-NET-01');
  assert.equal(r.score, rNet01.weight);
});

test('score caps at 100', () => {
  const result = makeResult({
    network: [
      { id: 'net.ip.public', value: '1.2.3.4' },
      { id: 'net.mac', value: 'AA:BB:CC:DD:EE:FF' },
      { id: 'net.wifi.ssid', value: 'HomeWifi' },
      { id: 'net.listening.ports', value: [1,2,3,4,5,6,7,8,9,10,11] },
      { id: 'net.vpn', value: false },
    ],
    filesystem: [
      { id: 'fs.ssh.keys', value: true },
      { id: 'fs.aws.config', value: true },
      { id: 'fs.docker.config', value: true },
      { id: 'fs.desktop.count', value: 60 },
      { id: 'fs.npm.global', value: 60 },
    ],
    hardware: [
      { id: 'hw.cpu.model', value: 'Intel i7' },
      { id: 'hw.memory.total', value: 16 * GB_BYTES },
      { id: 'hw.disk.total', value: 500 * GB_BYTES },
      { id: 'hw.system.serial', value: 'PF0XYZ123' },
      { id: 'hw.gpu.model', value: 'RTX 4090' },
      { id: 'hw.uptime', value: 35 * DAY_SECONDS },
    ],
    software: [{ id: 'sw.installed.count', value: 150 }],
    devtools: [
      { id: 'devtools.docker.containers', value: 8 },
      { id: 'devtools.node', value: 'v18' },
      { id: 'devtools.python', value: '3.11' },
      { id: 'devtools.git', value: 'git 2.40' },
    ],
    env: [
      { id: 'env.clipboard', value: 128 },
      { id: 'env.custom', value: 7 },
    ],
    behavior: [{ id: 'behavior.shellHistory', value: 1500 }],
    processes: [
      { id: 'proc.app.chrome', value: 'Chrome' },
      { id: 'proc.app.vscode', value: 'VSCode' },
      { id: 'proc.app.slack', value: 'Slack' },
    ],
  });
  const r = generateReport(result);
  assert.ok(r.score <= 100);
  assert.equal(r.score, 100);
});

test('R-NET-06 does NOT fire when proxy is a valid object', () => {
  const result = makeResult({
    network: [{ id: 'net.proxy', value: { http: null, https: null, noProxy: null } }],
  });
  const hit = evalRules(result);
  assert.ok(!hit.some((r) => r.id === 'R-NET-06'));
});

test('R-NET-06 fires when proxy is null/undefined', () => {
  const result = makeResult({
    network: [{ id: 'net.proxy', value: null }],
  });
  const hit = evalRules(result);
  assert.ok(hit.some((r) => r.id === 'R-NET-06'));
});

test('R-NET-06 fires when proxy key is missing', () => {
  const result = makeResult({ network: [] });
  const hit = evalRules(result);
  assert.ok(hit.some((r) => r.id === 'R-NET-06'));
});

test('radar dimensions cap at DIM_MAX', () => {
  const result = makeResult({
    network: [
      { id: 'net.ip.public', value: '1.2.3.4' },
      { id: 'net.mac', value: 'AA:BB:CC:DD:EE:FF' },
      { id: 'net.wifi.ssid', value: 'HomeWifi' },
      { id: 'net.listening.ports', value: [1,2,3,4,5,6,7,8,9,10,11] },
      { id: 'net.vpn', value: false },
    ],
  });
  const r = generateReport(result);
  assert.ok(r.radar.network <= DIM_MAX.network);
});

test('topRisks returns at most 3 items', () => {
  const result = makeResult({
    network: [
      { id: 'net.ip.public', value: '1.2.3.4' },
      { id: 'net.mac', value: 'AA:BB:CC:DD:EE:FF' },
      { id: 'net.wifi.ssid', value: 'HomeWifi' },
      { id: 'net.listening.ports', value: [1,2,3,4,5,6,7,8,9,10,11] },
    ],
    filesystem: [{ id: 'fs.ssh.keys', value: true }],
  });
  const r = generateReport(result);
  assert.ok(r.topRisks.length <= 3);
});

test('topRisks items have rank starting at 1', () => {
  const result = makeResult({
    network: [{ id: 'net.ip.public', value: '1.2.3.4' }],
  });
  const r = generateReport(result);
  if (r.topRisks.length > 0) {
    assert.equal(r.topRisks[0].rank, 1);
  }
});

test('SSH + AWS combo produces merged top risk', () => {
  const result = makeResult({
    filesystem: [
      { id: 'fs.ssh.keys', value: true },
      { id: 'fs.aws.config', value: true },
    ],
  });
  const r = generateReport(result);
  assert.ok(r.topRisks.some((t) => t.label.includes('SSH + AWS')));
});

test('markdown contains score and sections', () => {
  const result = makeResult({
    network: [{ id: 'net.ip.public', value: '1.2.3.4' }],
  });
  const r = generateReport(result);
  assert.ok(r.markdown.includes('总评分'));
  assert.ok(r.markdown.includes('雷达图'));
  assert.ok(r.markdown.includes('Top 3'));
  assert.ok(r.markdown.includes('命中规则明细'));
  assert.ok(r.markdown.includes('改善建议'));
});

test('redactMarkdown replaces IP addresses', () => {
  const md = '你的公网 IP 是 192.168.1.100。';
  const redacted = redactMarkdown(md);
  assert.ok(!redacted.includes('192.168.1.100'));
  assert.ok(redacted.includes('[IP已脱敏]'));
});

test('redactMarkdown replaces MAC addresses', () => {
  const md = 'MAC: AA:BB:CC:DD:EE:FF';
  const redacted = redactMarkdown(md);
  assert.ok(!redacted.includes('AA:BB:CC:DD:EE:FF'));
  assert.ok(redacted.includes('[MAC已脱敏]'));
});

test('redactMarkdown replaces user directory paths', () => {
  const md = 'Found at /Users/alice/file and C:\\Users\\bob\\data';
  const redacted = redactMarkdown(md);
  assert.ok(!redacted.includes('/Users/alice'));
  assert.ok(!redacted.includes('C:\\Users\\bob'));
});

test('redactMarkdown handles empty/null input', () => {
  assert.equal(redactMarkdown(''), '');
  assert.equal(redactMarkdown(null), null);
});

test('generateExportReport with redact=true redacts markdown', () => {
  const result = makeResult({
    network: [{ id: 'net.ip.public', value: '1.2.3.4' }],
  });
  const r = generateExportReport(result, { redact: true });
  assert.equal(r.redacted, true);
});

test('generateExportReport without redact does not set redacted flag', () => {
  const result = makeResult({});
  const r = generateExportReport(result, {});
  assert.ok(!r.redacted);
});

test('flattenValues returns id->value map', () => {
  const result = makeResult({
    hardware: [{ id: 'hw.hostname', value: 'MyPC' }],
    network: [{ id: 'net.ip', value: '1.2.3.4' }],
  });
  const flat = flattenValues(result);
  assert.equal(flat['hw.hostname'], 'MyPC');
  assert.equal(flat['net.ip'], '1.2.3.4');
});

test('rule condition exceptions are caught and treated as no-hit', () => {
  const result = makeResult({
    network: [{ id: 'net.listening.ports', value: 'not-an-array' }],
  });
  const hit = evalRules(result);
  assert.ok(!hit.some((r) => r.id === 'R-NET-04'));
});

test('isDefaultHostname pattern - DESKTOP- prefix is default', () => {
  const result = makeResult({
    hardware: [{ id: 'hw.hostname', value: 'DESKTOP-ABC1234' }],
  });
  const hit = evalRules(result);
  assert.ok(!hit.some((r) => r.id === 'R-SYS-05'));
});

test('isDefaultHostname pattern - custom hostname triggers R-SYS-05', () => {
  const result = makeResult({
    hardware: [{ id: 'hw.hostname', value: 'alice-pc' }],
  });
  const hit = evalRules(result);
  assert.ok(hit.some((r) => r.id === 'R-SYS-05'));
});
