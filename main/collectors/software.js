const os = require('os');
const fs = require('fs');
const path = require('path');
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const { runShell, buildPowershell } = require('../utils/exec');
const { exists } = require('../utils/platform');

async function countInstalledSoftware() {
  if (process.platform === 'win32') {
    const ps =
      "$ErrorActionPreference='SilentlyContinue';" +
      '$paths=@(\'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',' +
      '\'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',' +
      '\'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\');' +
      '(Get-ItemProperty $paths | Where-Object { $_.DisplayName } | Measure-Object).Count';
    const r = await runShell(buildPowershell(ps), { maxBuffer: 2 * 1024 * 1024 });
    if (r.ok) {
      const n = parseInt(r.stdout, 10);
      if (Number.isFinite(n)) return n;
    }
    const r2 = await runShell('wmic product get name /format:csv', { maxBuffer: 4 * 1024 * 1024 });
    if (r2.ok) {
      const lines = r2.stdout.split(/\r?\n/).filter((l) => l.trim() && !/^Node/i.test(l));
      return Math.max(0, lines.length - 1);
    }
    return null;
  }
  if (process.platform === 'darwin') {
    const r = await runShell('ls /Applications | wc -l');
    if (r.ok) {
      const n = parseInt(r.stdout, 10);
      if (Number.isFinite(n)) return n;
    }
    return null;
  }
  const r = await runShell('dpkg -l 2>/dev/null | grep -c "^ii"');
  if (r.ok) {
    const n = parseInt(r.stdout, 10);
    if (Number.isFinite(n)) return n;
  }
  const r2 = await runShell('rpm -qa 2>/dev/null | wc -l');
  if (r2.ok) {
    const n = parseInt(r2.stdout, 10);
    if (Number.isFinite(n)) return n;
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
    const r = await runShell(
      'reg query "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice" /v ProgId'
    );
    if (r.ok) {
      const m = r.stdout.match(/ProgId\s+REG_SZ\s+(\S+)/);
      return m ? m[1] : '';
    }
    return '';
  }
  if (process.platform === 'darwin') {
    const r = await runShell(
      'defaults read com.apple.LaunchServices/com.apple.launchservices.secure 2>/dev/null | grep -B1 "https" | grep -o \'"[^"]*"$\' | head -1'
    );
    if (r.ok) {
      const v = r.stdout.replace(/^"|"$/g, '');
      return v || '';
    }
    return '';
  }
  const r = await runShell('xdg-settings get default-web-browser');
  return r.ok ? r.stdout : '';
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
  const r = await runShell('echo $SHELL');
  return r.ok && r.stdout ? r.stdout : '未检测';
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
          explanation: '你安装的软件总数——大致能看出你是普通用户还是重度软件爱好者。少于 50 个可能是轻度用户，超过 200 个往往是开发、设计或视频编辑等专业领域。',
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
          explanation: '你装了哪些"大众软件"——我们只检查了 Chrome、Firefox、Edge、VSCode、IntelliJ 等少数常见软件，但足以勾勒你的职业轮廓。装了 IntelliJ IDEA 和 Docker 的人很可能是后端开发；装了 Adobe Creative Suite 的人可能是设计师。',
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
          explanation: '你的默认浏览器——暴露你的核心工作流。默认浏览器是 Chrome 还是 Firefox？这些组合形成了你的"工具链签名"。',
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
          explanation: '你的默认编辑器——暴露你的核心工作流。默认编辑器是 VSCode 还是 Vim？这些组合形成了你的"工具链签名"。',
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
          explanation: '你的 Shell 类型（bash、zsh、cmd、PowerShell）——透露出你的终端环境是 Linux/macOS 还是 Windows。使用 zsh 且配置了 oh-my-zsh 的人，大概率是深度 macOS 用户且热衷定制。',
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
