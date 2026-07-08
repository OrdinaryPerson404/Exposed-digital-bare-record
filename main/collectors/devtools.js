const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const util = require('util');
const exec = util.promisify(require('child_process').exec);

async function runCmd(cmd, opts = {}) {
  try {
    const { stdout, stderr } = await exec(cmd, { windowsHide: true, ...opts });
    return { ok: true, stdout: (stdout || '').trim(), stderr: (stderr || '').trim() };
  } catch (err) {
    return { ok: false, stdout: '', stderr: '', err };
  }
}

function firstLine(text) {
  if (!text) return '';
  return text.split(/\r?\n/)[0].trim();
}

async function getPythonVersion() {
  let r = await runCmd('python3 --version');
  if (!r.ok || !r.stdout) r = await runCmd('python --version');
  if (!r.ok || !r.stdout) r = await runCmd('py --version');
  if (!r.ok || !r.stdout) return '';
  return firstLine(r.stdout);
}

async function getJavaVersion() {
  const r = await runCmd('java -version');
  if (!r.ok) return '';
  const text = (r.stderr || r.stdout || '').trim();
  return firstLine(text);
}

async function getGitVersion() {
  const r = await runCmd('git --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

async function getDockerVersion() {
  const r = await runCmd('docker --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

async function getDockerContainerCount() {
  if (process.platform === 'win32') {
    const r = await runCmd('docker ps -q | find /c /v ""', { shell: 'cmd.exe' });
    if (!r.ok) return -1;
    const n = parseInt(r.stdout, 10);
    return Number.isFinite(n) ? n : -1;
  }
  const r = await runCmd('docker ps -q | wc -l');
  if (!r.ok) return -1;
  const n = parseInt(r.stdout, 10);
  return Number.isFinite(n) ? n : -1;
}

async function getDockerImageCount() {
  if (process.platform === 'win32') {
    const r = await runCmd('docker images -q | find /c /v ""', { shell: 'cmd.exe' });
    if (!r.ok) return -1;
    const n = parseInt(r.stdout, 10);
    return Number.isFinite(n) ? n : -1;
  }
  const r = await runCmd('docker images -q | wc -l');
  if (!r.ok) return -1;
  const n = parseInt(r.stdout, 10);
  return Number.isFinite(n) ? n : -1;
}

async function getNpmVersion() {
  const r = await runCmd('npm --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

async function getPnpmVersion() {
  const r = await runCmd('pnpm --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

/** @type {CollectorModule} */
module.exports = {
  id: 'devtools',
  category: CATEGORY.DEVTOOLS,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    points.push(
      createDataPoint({
        id: 'devtools.node',
        category: CATEGORY.DEVTOOLS,
        label: 'Node.js 版本',
        value: process.version,
        displayValue: process.version,
        sensitivity: SENSITIVITY.LOW,
        sourceApi: 'process.version',
        explanation: '这个应用自报了它内置的 Node.js 运行时版本。它反映桌面应用背后的 JS 后端能力。',
      })
    );

    try {
      const py = await getPythonVersion();
      points.push(
        createDataPoint({
          id: 'devtools.python',
          category: CATEGORY.DEVTOOLS,
          label: 'Python 版本',
          value: py || '',
          displayValue: py ? py : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'python3 --version / python --version',
          explanation: '你的系统自报了 Python 解释器的版本。它暗示你是否在做数据、AI 或脚本类开发。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.python',
          category: CATEGORY.DEVTOOLS,
          label: 'Python 版本',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'python3 --version / python --version',
          explanation: '我们没能探测到 Python。',
        })
      );
    }

    try {
      const java = await getJavaVersion();
      points.push(
        createDataPoint({
          id: 'devtools.java',
          category: CATEGORY.DEVTOOLS,
          label: 'Java 版本',
          value: java || '',
          displayValue: java ? java : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'java -version (stderr)',
          explanation: '你的系统自报了 Java（JRE/JDK）的版本。顺带一提，java -version 的输出走的是 stderr——不是 stdout。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.java',
          category: CATEGORY.DEVTOOLS,
          label: 'Java 版本',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'java -version (stderr)',
          explanation: '我们没能探测到 Java。',
        })
      );
    }

    try {
      const git = await getGitVersion();
      points.push(
        createDataPoint({
          id: 'devtools.git',
          category: CATEGORY.DEVTOOLS,
          label: 'Git 版本',
          value: git || '',
          displayValue: git ? git : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'git --version',
          explanation: '你的系统自报了 Git 版本。绝大多数开发者的机器都装了它——它几乎是开发环境的出厂配置。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.git',
          category: CATEGORY.DEVTOOLS,
          label: 'Git 版本',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'git --version',
          explanation: '我们没能探测到 Git。',
        })
      );
    }

    try {
      const docker = await getDockerVersion();
      points.push(
        createDataPoint({
          id: 'devtools.docker',
          category: CATEGORY.DEVTOOLS,
          label: 'Docker 版本',
          value: docker || '',
          displayValue: docker ? docker : '未检测（未安装或未运行）',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'docker --version',
          explanation: '你的系统自报了 Docker 是否安装。Docker 常被用于容器化开发、跑数据库与服务。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.docker',
          category: CATEGORY.DEVTOOLS,
          label: 'Docker 版本',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'docker --version',
          explanation: '我们没能探测到 Docker。',
        })
      );
    }

    try {
      const n = await getDockerContainerCount();
      points.push(
        createDataPoint({
          id: 'devtools.docker.containers',
          category: CATEGORY.DEVTOOLS,
          label: 'Docker 运行容器数',
          value: n,
          displayValue: n >= 0 ? `${n} 个` : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'docker ps -q | wc -l',
          explanation:
            '你的系统自报了正在运行的 Docker 容器数量。它暴露你机器上正在跑哪些服务——数据库、Redis、Kafka，之类。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.docker.containers',
          category: CATEGORY.DEVTOOLS,
          label: 'Docker 运行容器数',
          value: -1,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'docker ps -q | wc -l',
          explanation: '我们没能读到容器数量。',
        })
      );
    }

    try {
      const n = await getDockerImageCount();
      points.push(
        createDataPoint({
          id: 'devtools.docker.images',
          category: CATEGORY.DEVTOOLS,
          label: 'Docker 镜像数',
          value: n,
          displayValue: n >= 0 ? `${n} 个` : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'docker images -q | wc -l',
          explanation: '你的系统自报了本地缓存的 Docker 镜像数量。镜像列表能反映你的常用技术栈——postgres、nginx、node，之类。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.docker.images',
          category: CATEGORY.DEVTOOLS,
          label: 'Docker 镜像数',
          value: -1,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'docker images -q | wc -l',
          explanation: '我们没能读到镜像数量。',
        })
      );
    }

    try {
      const npm = await getNpmVersion();
      const pnpm = await getPnpmVersion();
      let display = npm ? `npm ${npm}` : 'npm 未检测';
      if (pnpm) display += ` / pnpm ${pnpm}`;
      points.push(
        createDataPoint({
          id: 'devtools.pmm',
          category: CATEGORY.DEVTOOLS,
          label: '包管理器版本',
          value: { npm: npm || '', pnpm: pnpm || '' },
          displayValue: display,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'npm --version / pnpm --version',
          explanation: '你的系统自报了 Node 生态的包管理器版本。pnpm 是可选的——没装就只展示 npm。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'devtools.pmm',
          category: CATEGORY.DEVTOOLS,
          label: '包管理器版本',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'npm --version / pnpm --version',
          explanation: '我们没能探测到包管理器。',
        })
      );
    }

    return points;
  },
};
