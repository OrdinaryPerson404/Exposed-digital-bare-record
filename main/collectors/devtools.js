const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const { runShell } = require('../utils/exec');

function firstLine(text) {
  if (!text) return '';
  return text.split(/\r?\n/)[0].trim();
}

async function getPythonVersion() {
  let r = await runShell('python3 --version');
  if (!r.ok || !r.stdout) r = await runShell('python --version');
  if (!r.ok || !r.stdout) r = await runShell('py --version');
  if (!r.ok || !r.stdout) return '';
  return firstLine(r.stdout);
}

async function getJavaVersion() {
  const r = await runShell('java -version');
  if (!r.ok) return '';
  const text = (r.stderr || r.stdout || '').trim();
  return firstLine(text);
}

async function getGitVersion() {
  const r = await runShell('git --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

async function getDockerVersion() {
  const r = await runShell('docker --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

async function getDockerContainerCount() {
  if (process.platform === 'win32') {
    const r = await runShell('docker ps -q | find /c /v ""', { shell: 'cmd.exe' });
    if (!r.ok) return -1;
    const n = parseInt(r.stdout, 10);
    return Number.isFinite(n) ? n : -1;
  }
  const r = await runShell('docker ps -q | wc -l');
  if (!r.ok) return -1;
  const n = parseInt(r.stdout, 10);
  return Number.isFinite(n) ? n : -1;
}

async function getDockerImageCount() {
  if (process.platform === 'win32') {
    const r = await runShell('docker images -q | find /c /v ""', { shell: 'cmd.exe' });
    if (!r.ok) return -1;
    const n = parseInt(r.stdout, 10);
    return Number.isFinite(n) ? n : -1;
  }
  const r = await runShell('docker images -q | wc -l');
  if (!r.ok) return -1;
  const n = parseInt(r.stdout, 10);
  return Number.isFinite(n) ? n : -1;
}

async function getNpmVersion() {
  const r = await runShell('npm --version');
  if (!r.ok) return '';
  return firstLine(r.stdout);
}

async function getPnpmVersion() {
  const r = await runShell('pnpm --version');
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
        explanation: 'Node.js 版本——你的技术栈一目了然。正在用 Node 18 的人，很可能在维护现代化项目；还在用 Node 10 的人，可能在维护遗留系统。',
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
          explanation: 'Python 版本——你的技术栈一目了然。正在用 Python 3.11 的人，很可能在搞数据或 AI；还在用 Python 2.7 的人，可能在维护遗留系统。',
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
          explanation: 'Java 版本——你的技术栈一目了然。正在用 Java 17 的人，很可能在维护现代化项目；版本越旧，越可能在维护遗留系统。',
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
          explanation: 'Git 版本——绝大多数开发者的机器都装了它，它几乎是开发环境的出厂配置。',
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
          explanation: 'Docker 版本——暗示你接触容器技术。有 Docker 的人，说明你已经把容器化作为日常工具。',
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
          explanation: 'Docker 当前运行的容器数——暴露你在跑哪些服务（数据库、缓存、微服务）。正在跑 MySQL、Redis、Nginx 容器的你，大概率在做 Web 开发或微服务部署。',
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
          explanation: 'Docker 镜像数——你拉取的镜像列表能反映你的常用技术栈——postgres、nginx、node，之类。',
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
          explanation: 'npm、pnpm 的版本——包管理器的选择反映团队或个人的技术偏好。用 pnpm 的人往往更追求性能和磁盘效率；用 yarn 的人可能习惯了 Facebook 生态。',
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
