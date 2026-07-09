const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const util = require('util');
const exec = util.promisify(require('child_process').exec);

const STANDARD_ENV_VARS = new Set([
  'PATH', 'Path', 'PWD', 'OLDPWD', 'HOME', 'USER', 'USERNAME', 'LOGNAME',
  'SHELL', 'TEMP', 'TMP', 'TMPDIR', 'EDITOR', 'VISUAL', 'LANG', 'LANGUAGE',
  'LC_ALL', 'LC_CTYPE', 'LC_COLLATE', 'LC_MESSAGES', 'LC_MONETARY', 'LC_NUMERIC',
  'LC_TIME', 'TERM', 'COLORTERM', 'SHLVL', '_', 'PS1', 'PROMPT', 'PROMPT_COMMAND',
  'HOSTNAME', 'HOSTTYPE', 'MACHTYPE', 'OSTYPE', 'POSIXLY_CORRECT',
  'OS', 'COMPUTERNAME', 'USERDOMAIN', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA',
  'PROGRAMDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432',
  'SystemRoot', 'SystemDrive', 'WINDIR', 'ComSpec', 'PATHEXT',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'PROCESSOR_IDENTIFIER',
  'PROCESSOR_LEVEL', 'PROCESSOR_REVISION', 'PUBLIC', 'OneDrive',
  'HOMEDRIVE', 'HOMEPATH', 'DATE', 'RANDOM', 'CD', 'ERRORLEVEL', 'CMDCMDLINE',
  'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'TERM_SESSION_ID',
  'SECURITYSESSIONID', 'ITERM_PROFILE', 'XPC_FLAGS', 'XPC_SERVICE_NAME',
  'DISPLAY', 'WAYLAND_DISPLAY', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_SESSION_ID',
  'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP',
  'XDG_DATA_DIRS', 'XDG_CONFIG_DIRS', 'XDG_MENU_PREFIX', 'XDG_SEAT',
  'XDG_VTNR', 'GTK_MODULES', 'QT_QPA_PLATFORM', 'QT_IM_MODULE',
  'XMODIFIERS', 'DESKTOP_SESSION', 'GDMSESSION', 'GTK_RC_FILES',
  'GTK2_RC_FILES', 'INVOCATION_ID', 'JOURNAL_STREAM', 'COLUMNS', 'LINES',
]);

const STANDARD_ENV_PREFIXES = [
  'npm_', 'npm_config_', 'npm_package_', 'npm_lifecycle_', 'NODE_', 'ELECTRON_',
  'INIT_CWD', 'OLD_CWD', 'ORIGINAL_PATH', 'ORIGINAL_XDG_CURRENT_DESKTOP',
  'PYTHON', 'JAVA_', 'JDK_', 'JRE_', 'M2_HOME', 'MAVEN_', 'GRADLE_',
  'CHROME_', 'CHROMIUM_', 'DOTNET_', 'MSBUILD_', 'VSAPPID_', 'VSINSTALLDIR',
  'VCINSTALLDIR', 'WindowsSDKDir', 'UCRTVersion',
];

function isStandardEnvVar(name) {
  if (STANDARD_ENV_VARS.has(name)) return true;
  return STANDARD_ENV_PREFIXES.some((prefix) => name.startsWith(prefix));
}

async function readClipboardText() {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await exec(
        'powershell -NoProfile -NonInteractive -Command "Get-Clipboard"',
        { windowsHide: true }
      );
      return stdout;
    } catch {
      return '';
    }
  }
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await exec('pbpaste', { windowsHide: true });
      return stdout;
    } catch {
      return '';
    }
  }
  if (process.platform === 'linux') {
    try {
      const { stdout } = await exec(
        'xclip -selection clipboard -o 2>/dev/null || xsel --clipboard --output 2>/dev/null',
        { windowsHide: true }
      );
      return stdout;
    } catch {
      return '';
    }
  }
  return '';
}

async function probeClipboardNonTextType() {
  if (process.platform === 'win32') {
    try {
      const ps =
        'Add-Type -AssemblyName System.Windows.Forms; ' +
        'if ([Windows.Forms.Clipboard]::ContainsImage()) { "image" } ' +
        'elseif ([Windows.Forms.Clipboard]::ContainsFileDropList()) { "files" } ' +
        'else { "empty" }';
      const { stdout } = await exec(
        'powershell -NoProfile -NonInteractive -Command "' + ps.replace(/"/g, '`"') + '"',
        { windowsHide: true }
      );
      const out = stdout.trim();
      if (out === 'image' || out === 'files' || out === 'empty') return out;
    } catch {
      return 'empty';
    }
    return 'empty';
  }
  if (process.platform === 'linux') {
    try {
      const { stdout } = await exec('xclip -selection clipboard -o -t TARGETS 2>/dev/null', {
        windowsHide: true,
      });
      const targets = stdout.split(/\s+/);
      if (targets.some((t) => t.startsWith('image/'))) return 'image';
      if (targets.includes('text/uri-list')) return 'files';
      return 'empty';
    } catch {
      return 'empty';
    }
  }
  return 'empty';
}

async function readClipboardMeta() {
  let text = '';
  let readOk = true;
  try {
    text = await readClipboardText();
  } catch {
    readOk = false;
  }
  if (!readOk) {
    return { length: 0, type: 'unknown', available: false };
  }
  const byteLen = Buffer.byteLength(text, 'utf8');
  if (text && text.length > 0) {
    return { length: byteLen, type: 'text', available: true };
  }
  const probed = await probeClipboardNonTextType();
  return { length: byteLen, type: probed, available: true };
}

function getPathInfo() {
  const raw = process.env.PATH || process.env.Path || '';
  if (!raw) return { count: 0, length: 0 };
  const sep = process.platform === 'win32' ? ';' : ':';
  const parts = raw.split(sep).filter((p) => p.length > 0);
  return { count: parts.length, length: raw.length };
}

function getEditor() {
  return process.env.EDITOR || process.env.VISUAL || '';
}

function getBasicEnvNames() {
  const candidates = [
    'HOME', 'USER', 'USERNAME', 'LOGNAME', 'SHELL', 'TEMP', 'TMP', 'TMPDIR',
    'EDITOR', 'VISUAL', 'LANG', 'LC_ALL', 'TERM', 'PWD', 'OLDPWD',
    'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'COMPUTERNAME', 'USERDOMAIN',
    'HOMEDRIVE', 'HOMEPATH', 'XDG_CURRENT_DESKTOP', 'XDG_RUNTIME_DIR',
    'DISPLAY', 'WAYLAND_DISPLAY',
  ];
  return candidates.filter((name) => {
    const v = process.env[name];
    return v !== undefined && v !== null;
  });
}

function countCustomEnvVars() {
  const all = Object.keys(process.env);
  const custom = all.filter((name) => !isStandardEnvVar(name));
  return { total: all.length, custom: custom.length };
}

/** @type {CollectorModule} */
module.exports = {
  id: 'env',
  category: CATEGORY.ENV,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    try {
      const cb = await readClipboardMeta();
      let display;
      if (!cb.available) {
        display = '未检测';
      } else if (cb.length === 0 && cb.type !== 'image' && cb.type !== 'files') {
        display = '空剪贴板';
      } else {
        display = `非空（${cb.length} 字节，类型：${cb.type}）`;
      }
      points.push(
        createDataPoint({
          id: 'env.clipboard',
          category: CATEGORY.ENV,
          label: '剪贴板内容',
          value: cb.available ? cb.length : -1,
          displayValue: display,
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'native clipboard (Get-Clipboard / pbpaste / xclip)',
          explanation: '你的剪贴板内容——我们只统计了字节数和类型（文本/图片/文件），绝不读取具体内容。但就算这样，也能知道你的剪贴板里是否可能藏着密码、链接或敏感文件。剪贴板里有 200 字节的文本，可能是复制了一段链接或密码；有图片数据，可能是截了图。',
          riskNote: '剪贴板常被当作密码、OTP 的临时中转站——任何同权限进程都能读它，不需要任何权限。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'env.clipboard',
          category: CATEGORY.ENV,
          label: '剪贴板内容',
          value: -1,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'native clipboard (Get-Clipboard / pbpaste / xclip)',
          explanation: '剪贴板这次没读出来。它可能含密码、OTP——所以我们只展示长度与类型。',
        })
      );
    }

    try {
      const pi = getPathInfo();
      points.push(
        createDataPoint({
          id: 'env.path',
          category: CATEGORY.ENV,
          label: 'PATH 环境变量',
          value: pi.count,
          displayValue: `${pi.count} 条路径（总长 ${pi.length} 字符）`,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'process.env.PATH',
          explanation: '你的 PATH 环境变量——我们只展示它有多少条、总长多少，不显示每条具体路径。但路径数量已经能反映你安装了多丰富的工具链。PATH 有 50 条路径，说明你装了无数工具，很可能是开发者；PATH 只有 5 条，可能是普通用户。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'env.path',
          category: CATEGORY.ENV,
          label: 'PATH 环境变量',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'process.env.PATH',
          explanation: 'PATH 这次没读出来。',
        })
      );
    }

    try {
      const editor = getEditor();
      points.push(
        createDataPoint({
          id: 'env.editor',
          category: CATEGORY.ENV,
          label: 'EDITOR / VISUAL',
          value: editor || '',
          displayValue: editor ? editor : '未设置',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env.EDITOR || process.env.VISUAL',
          explanation: '你的 EDITOR/VISUAL 变量——你习惯用什么命令行编辑器。vim、nano、code——每个都透露你的编辑器偏好。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'env.editor',
          category: CATEGORY.ENV,
          label: 'EDITOR / VISUAL',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env.EDITOR || process.env.VISUAL',
          explanation: 'EDITOR 这次没读出来。',
        })
      );
    }

    try {
      const names = getBasicEnvNames();
      points.push(
        createDataPoint({
          id: 'env.basic',
          category: CATEGORY.ENV,
          label: '基础环境变量',
          value: names.length,
          displayValue: names.length > 0 ? `${names.length} 项：${names.join('、')}` : '无',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env[HOME|USER|SHELL|...]',
          explanation: '基础环境变量（HOME、USER、SHELL 等）——我们只列出它们的名字，不显示值。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'env.basic',
          category: CATEGORY.ENV,
          label: '基础环境变量',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'process.env[HOME|USER|SHELL|...]',
          explanation: '基础变量这次没读出来。',
        })
      );
    }

    try {
      const c = countCustomEnvVars();
      points.push(
        createDataPoint({
          id: 'env.custom',
          category: CATEGORY.ENV,
          label: '自定义环境变量',
          value: c.custom,
          displayValue: `${c.custom} 个（共 ${c.total} 项中）`,
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'Object.keys(process.env).filter(nonStandard)',
          explanation: '非标准的自定义环境变量——我们只统计数量，绝不列出名称或值。这可能是最危险的地方，因为很多人会把 API_KEY、数据库连接串、私密 token 写在环境变量里。如果你有超过 10 个自定义变量，你的风险陡增。',
          riskNote: '自定义环境变量是凭据泄露的高发区——光看数量，就能看出这台机器挂了多少密钥和配置。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'env.custom',
          category: CATEGORY.ENV,
          label: '自定义环境变量',
          value: -1,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'Object.keys(process.env).filter(nonStandard)',
          explanation: '自定义变量这次没统计出来。我们只统计数量，绝不展示值。',
        })
      );
    }

    return points;
  },
};
