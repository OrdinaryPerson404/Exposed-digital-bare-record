'use strict';

const { generateReport } = require('./local-reporter');

const GB_BYTES = 1024 * 1024 * 1024;
const DAY_SECONDS = 24 * 3600;

function makeSample() {
  return {
    schemaVersion: 1,
    collectedAt: 1700000000000,
    platform: 'win32',
    modules: {
      hardware: [
        { id: 'hw.hostname', value: 'DESKTOP-ABC1234' },
        { id: 'hw.cpu.model', value: 'Intel i7-12700K' },
        { id: 'hw.gpu.model', value: 'NVIDIA RTX 3070' },
        { id: 'hw.memory.total', value: 34359738368 },
        { id: 'hw.disk.total', value: 512000000000 },
        { id: 'hw.uptime', value: 8 * DAY_SECONDS },
        { id: 'hw.system.serial', value: 'PF0XYZ123' },
      ],
      network: [
        { id: 'net.ip.public', value: '203.0.113.42' },
        { id: 'net.mac', value: 'AA:BB:CC:DD:EE:FF' },
        { id: 'net.wifi.ssid', value: 'HomeWifi' },
        {
          id: 'net.listening.ports',
          value: [80, 443, 22, 3000, 5000, 8080, 8443, 9000, 3306, 5432, 6379, 27017],
        },
        { id: 'net.vpn', value: false },
        { id: 'net.proxy', value: { http: null, https: null, noProxy: null } },
        { id: 'net.dns', value: ['8.8.8.8', '114.114.114.114'] },
      ],
      filesystem: [
        { id: 'fs.desktop.count', value: 60 },
        { id: 'fs.downloads.count', value: 100 },
        { id: 'fs.userdir.sizes', value: 15 * GB_BYTES },
        { id: 'fs.gitconfig', value: true },
        { id: 'fs.ssh.keys', value: true },
        { id: 'fs.aws.config', value: true },
        { id: 'fs.docker.config', value: true },
        { id: 'fs.npm.global', value: 25 },
      ],
      software: [
        { id: 'sw.installed.count', value: 150 },
        { id: 'sw.default.browser', value: 'Chrome' },
      ],
      devtools: [
        { id: 'devtools.node', value: 'v18.0.0' },
        { id: 'devtools.python', value: 'Python 3.11' },
        { id: 'devtools.docker.containers', value: 8 },
        { id: 'devtools.git', value: 'git version 2.40.0' },
      ],
      env: [
        { id: 'env.clipboard', value: 128 },
        { id: 'env.custom', value: 7 },
      ],
      behavior: [
        { id: 'behavior.shellHistory', value: 1500 },
        { id: 'behavior.keyPresses', value: 80 },
      ],
    },
  };
}

const a = generateReport(makeSample());
const b = generateReport(makeSample());

const aStr = JSON.stringify(a);
const bStr = JSON.stringify(b);

if (aStr === bStr) {
  console.log('PASS: generateReport is deterministic (identical output)');
  console.log('score=' + a.score + ' level=' + a.level);
  console.log('radar=' + JSON.stringify(a.radar));
  console.log('topRisks=' + a.topRisks.length + ' hitRules=' + a.hitRules.length);
  process.exit(0);
} else {
  console.log('FAIL: generateReport produced different outputs');
  console.log('A: ' + aStr);
  console.log('B: ' + bStr);
  process.exit(1);
}
