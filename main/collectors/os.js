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
          explanation: '你的操作系统名称和版本——Windows 11 还是 macOS 15？它决定了你能不能被某些漏洞攻击，也暗示了你是不是还在用老旧设备。',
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
          explanation: '你的系统发行版本号——从它可以看出你是否装了最新的安全补丁。还在用旧版本的人，可能是老旧设备或特定行业。',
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
          explanation: '你的内核版本——更底层的系统指纹。x86_64 还是 arm64？后者暗示你可能在用苹果 M 系列芯片或树莓派。',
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
          explanation: '你的 CPU 指令集架构（如 x64 / arm64）——它决定了能在这里运行的二进制类型。x86_64 还是 arm64？后者暗示你可能在用苹果 M 系列芯片或树莓派。',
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
          explanation: '你的桌面环境（Windows 桌面、GNOME、KDE 等）——暴露你的使用偏好。喜欢 GNOME 还是 KDE？偏好简约还是功能丰富？这些有时也能反映性格。',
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
          explanation: '你的系统语言和地区设置——这能推断你大概率在哪个国家，使用什么语言，甚至你习惯的工作时间。语言设为 zh_CN 且时区为 GMT+8，大概率在中国大陆；设为 en_US 且时区为 GMT-5，可能在美国东海岸。',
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
          explanation: '你的用户名——这是最容易暴露真实身份的字段之一，往往就是你的姓名拼音或英文名。zhangwei、alice、admin——每个名字都带着信息。',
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
          explanation: '你的主目录路径——不仅暴露了用户名，还暴露了磁盘分区结构（C 盘还是 /home）。这在多系统用户身上尤其明显。',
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
