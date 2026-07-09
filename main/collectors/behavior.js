const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { runShell } = require('../utils/exec');

let APP_START_TIME;
try {
  const { workerData } = require('worker_threads');
  if (workerData && typeof workerData.appStartTime === 'number') {
    APP_START_TIME = workerData.appStartTime;
  }
} catch (e) {
  // worker_threads not available (shouldn't happen in Node)
}
if (!APP_START_TIME) {
  try {
    APP_START_TIME = require('../utils/app-start-time').getAppStartTime();
  } catch (e) {
    APP_START_TIME = Date.now();
  }
}

function countLinesSync(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    let count = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] === 0x0a) count++;
    }
    if (buf.length > 0 && buf[buf.length - 1] !== 0x0a) count++;
    return count;
  } catch (e) {
    return -1;
  }
}

async function getShellHistoryLines() {
  if (process.platform === 'win32') {
    const ps =
      'try { (Get-Content (Get-PSReadlineOption).HistorySavePath -ErrorAction Stop | Measure-Object -Line).Lines } catch { -1 }';
    const r = await runShell(
      'powershell -NoProfile -NonInteractive -Command "' + ps.replace(/"/g, '`"') + '"'
    );
    if (!r.ok) return -1;
    const n = parseInt(r.stdout, 10);
    return Number.isFinite(n) ? n : -1;
  }
  const home = os.homedir();
  const candidates = ['.zsh_history', '.bash_history'];
  for (const name of candidates) {
    const p = path.join(home, name);
    const n = countLinesSync(p);
    if (n >= 0) return n;
  }
  return -1;
}

function makeRendererPlaceholder(id, label, sourceApi, explanation) {
  return createDataPoint({
    id,
    category: CATEGORY.BEHAVIOR,
    label,
    value: 0,
    displayValue: '渲染进程统计中',
    sensitivity: SENSITIVITY.LOW,
    sourceApi,
    explanation,
  });
}

/** @type {CollectorModule} */
module.exports = {
  id: 'behavior',
  category: CATEGORY.BEHAVIOR,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    try {
      const lines = await getShellHistoryLines();
      points.push(
        createDataPoint({
          id: 'behavior.shellHistory',
          category: CATEGORY.BEHAVIOR,
          label: 'Shell 历史行数',
          value: lines,
          displayValue: lines >= 0 ? `${lines} 行` : '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.readFileSync(~/.bash_history) | Get-PSReadlineOption HistorySavePath',
          explanation: '你的 Shell 历史行数——只统计历史命令的总行数，不读取任何命令内容。但行数多寡也能反映你经常使用终端，可能涉及敏感操作。5000 行以上的历史记录，说明你每天都在敲命令，可能是运维或资深开发者。',
          riskNote: 'shell 历史是凭据和内网地址泄露的重灾区。所以本应用只统计条数。',
        })
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'behavior.shellHistory',
          category: CATEGORY.BEHAVIOR,
          label: 'Shell 历史行数',
          value: -1,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.readFileSync(~/.bash_history) | Get-PSReadlineOption HistorySavePath',
          explanation: '我们没能读到 Shell 历史的行数。即便读到，也只统计条数，不展示命令内容。',
        })
      );
    }

    try {
      const elapsedMs = Date.now() - APP_START_TIME;
      const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
      points.push(
        createDataPoint({
          id: 'behavior.appUptime',
          category: CATEGORY.BEHAVIOR,
          label: '应用启动时长',
          value: seconds,
          displayValue: `${seconds} 秒`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - appStartTime',
          explanation: '这个应用已经运行了多久——你停留的时间。你在阅读这份清单时，时钟在走。',
        })
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'behavior.appUptime',
          category: CATEGORY.BEHAVIOR,
          label: '应用启动时长',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - appStartTime',
          explanation: '我们没能算出启动时长。',
        })
      );
    }

    try {
      const elapsedMs = Date.now() - APP_START_TIME;
      const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
      points.push(
        createDataPoint({
          id: 'behavior.dwellTime',
          category: CATEGORY.BEHAVIOR,
          label: '用户停留时长',
          value: seconds,
          displayValue: `${seconds} 秒`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - appStartTime',
          explanation: '你停留在 Exposed 里的秒数。和"启动时长"是同一个数——只是视角换成了你。',
        })
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'behavior.dwellTime',
          category: CATEGORY.BEHAVIOR,
          label: '用户停留时长',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - appStartTime',
          explanation: '我们没能算出停留时长。',
        })
      );
    }

    points.push(
      makeRendererPlaceholder(
        'behavior.mouseMoves',
        '鼠标移动次数',
        'renderer:mousemove',
        '你的鼠标移动次数——从你打开页面到现在，你动了多少次鼠标。大量鼠标移动说明你在浏览或操作界面。'
      )
    );

    points.push(
      makeRendererPlaceholder(
        'behavior.keyPresses',
        '按键次数',
        'renderer:keydown',
        '你的键盘敲击次数——从你打开页面到现在，你按了多少次键。大量键盘敲击说明你在输入文字，可能是在写反馈或搜索。'
      )
    );

    points.push(
      makeRendererPlaceholder(
        'behavior.focusSwitches',
        '窗口焦点切换次数',
        'renderer:visibilitychange',
        '你切换窗口焦点的次数——你离开又回来多少次。频繁切换可能说明你同时在处理多任务，注意力分散。'
      )
    );

    points.push(
      makeRendererPlaceholder(
        'behavior.resizes',
        '窗口大小变化次数',
        'renderer:resize',
        '你调整窗口大小的次数——你拖拽边框的频次。这可能暗示你对排版有要求，或者窗口布局混乱。'
      )
    );

    return points;
  },
};
