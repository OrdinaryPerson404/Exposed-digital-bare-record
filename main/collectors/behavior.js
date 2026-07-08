const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const os = require('os');
const path = require('path');
const util = require('util');
const exec = util.promisify(require('child_process').exec);

const MODULE_LOAD_TIME = Date.now();

async function runCmd(cmd, opts = {}) {
  try {
    const { stdout } = await exec(cmd, { windowsHide: true, ...opts });
    return { ok: true, stdout: (stdout || '').trim() };
  } catch (err) {
    return { ok: false, stdout: '', err };
  }
}

async function getShellHistoryLines() {
  if (process.platform === 'win32') {
    const ps =
      'try { (Get-Content (Get-PSReadlineOption).HistorySavePath -ErrorAction Stop | Measure-Object -Line).Lines } catch { -1 }';
    const r = await runCmd(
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
    try {
      const r = await runCmd(`wc -l "${p}"`);
      if (r.ok) {
        const n = parseInt(r.stdout, 10);
        if (Number.isFinite(n)) return n;
      }
    } catch {
      // try next
    }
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
          sourceApi: 'wc -l ~/.bash_history | Get-PSReadlineOption HistorySavePath',
          explanation:
            '你的终端记下了命令历史的总行数。我们只展示行数，不展示任何命令——历史里可能有过 ssh root@ip、mysql -pSecret 这类东西。',
          riskNote: 'shell 历史是凭据和内网地址泄露的重灾区。所以本应用只统计条数。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'behavior.shellHistory',
          category: CATEGORY.BEHAVIOR,
          label: 'Shell 历史行数',
          value: -1,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'wc -l ~/.bash_history | Get-PSReadlineOption HistorySavePath',
          explanation: '我们没能读到 Shell 历史的行数。即便读到，也只统计条数，不展示命令内容。',
        })
      );
    }

    try {
      const elapsedMs = Date.now() - MODULE_LOAD_TIME;
      const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
      points.push(
        createDataPoint({
          id: 'behavior.appUptime',
          category: CATEGORY.BEHAVIOR,
          label: '应用启动时长',
          value: seconds,
          displayValue: `${seconds} 秒`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - moduleLoadTime',
          explanation: '从采集模块加载到现在，过去了这么多秒。它近似应用已经运行了多久。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'behavior.appUptime',
          category: CATEGORY.BEHAVIOR,
          label: '应用启动时长',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - moduleLoadTime',
          explanation: '我们没能算出启动时长。',
        })
      );
    }

    try {
      const elapsedMs = Date.now() - MODULE_LOAD_TIME;
      const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
      points.push(
        createDataPoint({
          id: 'behavior.dwellTime',
          category: CATEGORY.BEHAVIOR,
          label: '用户停留时长',
          value: seconds,
          displayValue: `${seconds} 秒`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - moduleLoadTime',
          explanation: '你停留在 Exposed 里的秒数。和"启动时长"是同一个数——只是视角换成你。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'behavior.dwellTime',
          category: CATEGORY.BEHAVIOR,
          label: '用户停留时长',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'Date.now() - moduleLoadTime',
          explanation: '我们没能算出停留时长。',
        })
      );
    }

    points.push(
      makeRendererPlaceholder(
        'behavior.mouseMoves',
        '鼠标移动次数',
        'renderer:mousemove',
        '你在应用窗口里移动鼠标的次数。我们在记录它——你移动鼠标这件事本身，正在被这个程序计数。'
      )
    );

    points.push(
      makeRendererPlaceholder(
        'behavior.keyPresses',
        '按键次数',
        'renderer:keydown',
        '你在应用窗口里的按键次数。我们在记录它——每一次按键，都在被这个程序计数。'
      )
    );

    points.push(
      makeRendererPlaceholder(
        'behavior.focusSwitches',
        '窗口焦点切换次数',
        'renderer:visibilitychange',
        '你切走、又切回 Exposed 窗口的次数。我们在记录它——你离开和回来的动作，都在被这个程序计数。'
      )
    );

    points.push(
      makeRendererPlaceholder(
        'behavior.resizes',
        '窗口大小变化次数',
        'renderer:resize',
        '你调整 Exposed 窗口尺寸的次数。我们在记录它——你拖动窗口边框这件事，正在被这个程序计数。'
      )
    );

    return points;
  },
};
