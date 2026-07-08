const os = require('os');
const util = require('util');
const exec = util.promisify(require('child_process').exec);
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');

async function readUnameKernel() {
  if (process.platform === 'win32') {
    return os.release();
  }
  try {
    const { stdout } = await exec('uname -r', { windowsHide: true });
    return stdout.trim();
  } catch {
    return os.release();
  }
}

function resolveDesktopEnv() {
  if (process.platform === 'win32') return 'Windows 桌面';
  if (process.platform === 'darwin') return 'Aqua';
  return process.env.XDG_CURRENT_DESKTOP || process.env.DESKTOP_SESSION || '未检测';
}

function resolveLocale() {
  return (
    process.env.LC_ALL ||
    process.env.LANG ||
    process.env.LC_MESSAGES ||
    (process.platform === 'win32' ? process.env.LANGUAGE : '') ||
    ''
  );
}

/** @type {CollectorModule} */
module.exports = {
  id: 'os',
  category: CATEGORY.OS,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    try {
      const osType = os.type();
      const platform = process.platform;
      const display = `${osType} (${platform})`;
      points.push(
        createDataPoint({
          id: 'os.name',
          category: CATEGORY.OS,
          label: '操作系统名称',
          value: display,
          displayValue: display,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'os.type() + process.platform',
          explanation: '你的系统自报了家族与 Node 识别出的平台标识——它决定了能在你这里运行的软件范围。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.name',
          category: CATEGORY.OS,
          label: '操作系统名称',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'os.type() + process.platform',
          explanation: '这次没能读到操作系统类型。',
        })
      );
    }

    try {
      const release = os.release();
      points.push(
        createDataPoint({
          id: 'os.version',
          category: CATEGORY.OS,
          label: '操作系统版本',
          value: release,
          displayValue: release,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'os.release()',
          explanation: '你的系统自报了发行版本号——从它可以看出你是否装了最新的安全补丁。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.version',
          category: CATEGORY.OS,
          label: '操作系统版本',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'os.release()',
          explanation: '这次没能读到操作系统版本。',
        })
      );
    }

    try {
      const kernel = await readUnameKernel();
      points.push(
        createDataPoint({
          id: 'os.kernel',
          category: CATEGORY.OS,
          label: '内核版本',
          value: kernel,
          displayValue: kernel,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: process.platform === 'win32' ? 'os.release()' : 'uname -r',
          explanation: '你的系统自报了内核构建号——部分漏洞只影响特定内核版本。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.kernel',
          category: CATEGORY.OS,
          label: '内核版本',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: process.platform === 'win32' ? 'os.release()' : 'uname -r',
          explanation: '这次没能读到内核版本。',
        })
      );
    }

    try {
      const arch = process.arch;
      points.push(
        createDataPoint({
          id: 'os.arch',
          category: CATEGORY.OS,
          label: '系统架构位数',
          value: arch,
          displayValue: arch,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.arch',
          explanation: '你的系统自报了 CPU 指令集架构（如 x64 / arm64）——它决定了能在这里运行的二进制类型。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.arch',
          category: CATEGORY.OS,
          label: '系统架构位数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.arch',
          explanation: '这次没能读到架构信息。',
        })
      );
    }

    try {
      const desktop = resolveDesktopEnv();
      points.push(
        createDataPoint({
          id: 'os.desktop',
          category: CATEGORY.OS,
          label: '桌面环境',
          value: desktop,
          displayValue: desktop,
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'linux'
              ? 'process.env.XDG_CURRENT_DESKTOP'
              : 'platform-default',
          explanation: '你的系统自报了图形桌面环境——它反映了你的使用习惯与默认的 GUI 工具链。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.desktop',
          category: CATEGORY.OS,
          label: '桌面环境',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env.XDG_CURRENT_DESKTOP',
          explanation: '这次没能读到桌面环境信息。',
        })
      );
    }

    try {
      const locale = resolveLocale();
      points.push(
        createDataPoint({
          id: 'os.locale',
          category: CATEGORY.OS,
          label: '系统语言 / 区域',
          value: locale || null,
          displayValue: locale || '未设置',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'process.env.LANG || process.env.LC_ALL',
          explanation: '你的系统自报了语言与区域设置——从它可以推断你所在的国家或语言偏好。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.locale',
          category: CATEGORY.OS,
          label: '系统语言 / 区域',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'process.env.LANG || process.env.LC_ALL',
          explanation: '这次没能读到区域设置。',
        })
      );
    }

    try {
      const username = os.userInfo().username;
      points.push(
        createDataPoint({
          id: 'os.username',
          category: CATEGORY.OS,
          label: '用户名',
          value: username,
          displayValue: username,
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'os.userInfo().username',
          explanation: '你的系统自报了当前登录的用户名。它可以和你的凭据、社交身份关联起来。',
          riskNote: '用户名是账户体系的核心标识——一旦泄露，可被用于钓鱼或爆破，而没有任何一个网站会告诉你它收走了它。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.username',
          category: CATEGORY.OS,
          label: '用户名',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'os.userInfo().username',
          explanation: '这次没能读到用户名。',
        })
      );
    }

    try {
      const homedir = os.userInfo().homedir;
      points.push(
        createDataPoint({
          id: 'os.homedir',
          category: CATEGORY.OS,
          label: '用户主目录',
          value: homedir,
          displayValue: homedir,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'os.userInfo().homedir',
          explanation: '你的系统自报了用户主目录的绝对路径——里面是你的个人配置与凭据文件，也暴露了你的用户名与盘符结构。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'os.homedir',
          category: CATEGORY.OS,
          label: '用户主目录',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'os.userInfo().homedir',
          explanation: '这次没能读到用户主目录。',
        })
      );
    }

    return points;
  },
};
