const os = require('os');
const fs = require('fs');
const path = require('path');
const util = require('util');
const exec = util.promisify(require('child_process').exec);
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');

const exists = (p) => {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
};

function buildPowershell(cmd) {
  return 'powershell -NoProfile -NonInteractive -Command "' + cmd.replace(/"/g, '`"') + '"';
}

async function countInstalledSoftware() {
  if (process.platform === 'win32') {
    const ps =
      "$ErrorActionPreference='SilentlyContinue';" +
      '$paths=@(\'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',' +
      '\'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',' +
      '\'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\');' +
      '(Get-ItemProperty $paths | Where-Object { $_.DisplayName } | Measure-Object).Count';
    try {
      const { stdout } = await exec(buildPowershell(ps), { windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
      const n = parseInt(stdout.trim(), 10);
      if (Number.isFinite(n)) return n;
    } catch {
      try {
        const { stdout } = await exec('wmic product get name /format:csv', { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
        const lines = stdout.split(/\r?\n/).filter((l) => l.trim() && !/^Node/i.test(l));
        return Math.max(0, lines.length - 1);
      } catch {
        return null;
      }
    }
    return null;
  }
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await exec('ls /Applications | wc -l', { windowsHide: true });
      const n = parseInt(stdout.trim(), 10);
      if (Number.isFinite(n)) return n;
    } catch {
      return null;
    }
    return null;
  }
  try {
    const { stdout } = await exec('dpkg -l 2>/dev/null | grep -c "^ii"', { windowsHide: true });
    const n = parseInt(stdout.trim(), 10);
    if (Number.isFinite(n)) return n;
  } catch {
    // try rpm
  }
  try {
    const { stdout } = await exec('rpm -qa 2>/dev/null | wc -l', { windowsHide: true });
    const n = parseInt(stdout.trim(), 10);
    if (Number.isFinite(n)) return n;
  } catch {
    return null;
  }
  return null;
}

function detectCommonApps() {
  const platform = process.platform;
  const localApp = process.env.LOCALAPPDATA || '';
  const progFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
  const progFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const apps = {
    Chrome: [],
    Firefox: [],
    Edge: [],
    VSCode: [],
    IntelliJ: [],
  };
  if (platform === 'win32') {
    apps.Chrome = [
      path.join(progFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(progFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    apps.Firefox = [
      path.join(progFiles, 'Mozilla Firefox', 'firefox.exe'),
      path.join(progFilesX86, 'Mozilla Firefox', 'firefox.exe'),
    ];
    apps.Edge = [
      path.join(progFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(progFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
    apps.VSCode = [
      path.join(progFiles, 'Microsoft VS Code', 'Code.exe'),
      path.join(localApp, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    ];
    apps.IntelliJ = [path.join(progFiles, 'JetBrains')];
  } else if (platform === 'darwin') {
    apps.Chrome = ['/Applications/Google Chrome.app'];
    apps.Firefox = ['/Applications/Firefox.app'];
    apps.Edge = ['/Applications/Microsoft Edge.app'];
    apps.VSCode = ['/Applications/Visual Studio Code.app'];
    apps.IntelliJ = ['/Applications/IntelliJ IDEA.app', '/Applications/IntelliJ IDEA CE.app'];
  } else {
    apps.Chrome = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    apps.Firefox = ['/usr/bin/firefox', '/usr/bin/firefox-esr'];
    apps.Edge = ['/usr/bin/microsoft-edge'];
    apps.VSCode = ['/usr/bin/code', '/usr/share/code'];
    apps.IntelliJ = ['/opt/idea', '/opt/jetbrains/idea'];
  }
  const found = [];
  for (const [name, candidates] of Object.entries(apps)) {
    if (candidates.some(exists)) found.push(name);
  }
  return found;
}

async function detectDefaultBrowser() {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await exec(
        'reg query "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice" /v ProgId',
        { windowsHide: true }
      );
      const m = stdout.match(/ProgId\s+REG_SZ\s+(\S+)/);
      return m ? m[1] : '';
    } catch {
      return '';
    }
  }
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await exec(
        'defaults read com.apple.LaunchServices/com.apple.launchservices.secure 2>/dev/null | grep -B1 "https" | grep -o \'"[^"]*"$\' | head -1',
        { windowsHide: true }
      );
      const v = stdout.trim().replace(/^"|"$/g, '');
      return v || '';
    } catch {
      return '';
    }
  }
  try {
    const { stdout } = await exec('xdg-settings get default-web-browser', { windowsHide: true });
    return stdout.trim();
  } catch {
    return '';
  }
}

function getEditor() {
  return process.env.EDITOR || process.env.VISUAL || '';
}

function getShell() {
  if (process.platform === 'win32') {
    return 'powershell / cmd';
  }
  return process.env.SHELL || '';
}

async function safeShellName() {
  if (process.platform === 'win32') return 'powershell / cmd';
  if (process.env.SHELL) return process.env.SHELL;
  try {
    const { stdout } = await exec('echo $SHELL', { windowsHide: true });
    return stdout.trim() || '未检测';
  } catch {
    return '未检测';
  }
}

/** @type {CollectorModule} */
module.exports = {
  id: 'software',
  category: CATEGORY.SOFTWARE,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    try {
      const count = await countInstalledSoftware();
      points.push(
        createDataPoint({
          id: 'sw.installed.count',
          category: CATEGORY.SOFTWARE,
          label: '安装软件总数',
          value: count,
          displayValue: count === null ? '未检测' : `${count} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'win32'
              ? 'Get-ItemProperty HKLM:\\...\\Uninstall\\*'
              : process.platform === 'darwin'
              ? 'ls /Applications | wc -l'
              : 'dpkg -l | wc -l',
          explanation: '你的系统自报了已安装的应用数量。它可以反映你使用场景的复杂度。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'sw.installed.count',
          category: CATEGORY.SOFTWARE,
          label: '安装软件总数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'platform-specific package manager',
          explanation: '我们没能读到已安装软件的数量。',
        })
      );
    }

    try {
      const apps = detectCommonApps();
      points.push(
        createDataPoint({
          id: 'sw.common.apps',
          category: CATEGORY.SOFTWARE,
          label: '常用软件列表（浏览器 / IDE）',
          value: apps,
          displayValue: apps.length > 0 ? apps.join('、') : '未检测到',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.existsSync(known install paths)',
          explanation: '我们扫了几个已知的安装路径，看你装了 Chrome、Firefox、Edge、VSCode、IntelliJ 中的哪些。这足以暴露你的开发与浏览习惯。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'sw.common.apps',
          category: CATEGORY.SOFTWARE,
          label: '常用软件列表（浏览器 / IDE）',
          value: [],
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.existsSync(known install paths)',
          explanation: '我们没能检测出你装了哪些常用软件。',
        })
      );
    }

    try {
      const browser = await detectDefaultBrowser();
      points.push(
        createDataPoint({
          id: 'sw.default.browser',
          category: CATEGORY.SOFTWARE,
          label: '默认浏览器',
          value: browser || null,
          displayValue: browser || '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'win32'
              ? 'reg query HKCU\\...\\UrlAssociations\\http\\UserChoice'
              : process.platform === 'darwin'
              ? 'defaults read com.apple.LaunchServices'
              : 'xdg-settings get default-web-browser',
          explanation: '你的系统自报了处理 http 链接的默认程序。它指向你偏好的浏览器。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'sw.default.browser',
          category: CATEGORY.SOFTWARE,
          label: '默认浏览器',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'platform-specific default browser query',
          explanation: '我们没能读到默认浏览器。',
        })
      );
    }

    try {
      const editor = getEditor();
      points.push(
        createDataPoint({
          id: 'sw.default.editor',
          category: CATEGORY.SOFTWARE,
          label: '默认编辑器',
          value: editor || null,
          displayValue: editor || '未设置',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env.EDITOR || process.env.VISUAL',
          explanation: '你的系统自报了终端默认调用的文本编辑器——比如 vim、nano、code。它反映你的开发习惯。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'sw.default.editor',
          category: CATEGORY.SOFTWARE,
          label: '默认编辑器',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env.EDITOR || process.env.VISUAL',
          explanation: '我们没能读到默认编辑器。',
        })
      );
    }

    try {
      const shell = await safeShellName();
      points.push(
        createDataPoint({
          id: 'sw.shell',
          category: CATEGORY.SOFTWARE,
          label: 'Shell 类型',
          value: shell,
          displayValue: shell,
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'win32'
              ? 'platform-default (powershell/cmd)'
              : 'process.env.SHELL',
          explanation: '你的系统自报了默认的命令行解释器。它反映你使用的终端环境与脚本语言。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'sw.shell',
          category: CATEGORY.SOFTWARE,
          label: 'Shell 类型',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env.SHELL',
          explanation: '我们没能读到 Shell 类型。',
        })
      );
    }

    return points;
  },
};
