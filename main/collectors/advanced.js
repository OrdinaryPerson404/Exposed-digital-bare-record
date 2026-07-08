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

async function getGraphics() {
  try {
    const si = require('systeminformation');
    return await si.graphics();
  } catch {
    return null;
  }
}

function getElectronDisplays() {
  try {
    const { screen } = require('electron');
    return screen.getAllDisplays();
  } catch {
    return null;
  }
}

async function getDisplays() {
  const g = await getGraphics();
  if (g && Array.isArray(g.displays) && g.displays.length > 0) {
    return { source: 'systeminformation', displays: g.displays };
  }
  const ed = getElectronDisplays();
  if (ed && ed.length > 0) {
    return { source: 'electron.screen', displays: ed };
  }
  return { source: 'none', displays: [] };
}

function formatDisplayList(displays) {
  return displays
    .map((d, i) => {
      const rx = d.resolutionX || d.width || d.bounds?.width || 0;
      const ry = d.resolutionY || d.height || d.bounds?.height || 0;
      const px = d.positionX != null ? d.positionX : d.bounds?.x != null ? d.bounds.x : 0;
      const py = d.positionY != null ? d.positionY : d.bounds?.y != null ? d.bounds.y : 0;
      return `#${i + 1} ${rx}x${ry} @(${px},${py})`;
    })
    .join(' | ');
}

function formatScaling(displays) {
  return displays
    .map((d, i) => {
      let s = d.scalingFactor;
      if (s == null) {
        const cur = d.currentResX || d.size?.width;
        const nat = d.resolutionX || d.width;
        if (cur && nat && nat > 0) {
          s = +(cur / nat).toFixed(2);
        }
      }
      return `#${i + 1} ${s != null ? s * 100 + '%' : '未知'}`;
    })
    .join(' | ');
}

function buildPowershell(cmd) {
  return 'powershell -NoProfile -NonInteractive -Command "' + cmd.replace(/"/g, '`"') + '"';
}

async function getUsbCount() {
  if (process.platform === 'linux') {
    const r = await runCmd('lsusb 2>/dev/null | wc -l');
    if (!r.ok) return { supported: true, count: -1 };
    const n = parseInt(r.stdout, 10);
    return { supported: true, count: Number.isFinite(n) ? n : -1 };
  }
  if (process.platform === 'win32') {
    const ps =
      "$ErrorActionPreference='SilentlyContinue';" +
      "(Get-PnpDevice -PresentOnly | Where-Object { $_.Class -eq 'USB' -or $_.Class -eq 'Hub' } | Measure-Object).Count";
    const r = await runCmd(buildPowershell(ps), { maxBuffer: 2 * 1024 * 1024 });
    if (!r.ok) return { supported: true, count: -1 };
    const n = parseInt(r.stdout, 10);
    return { supported: true, count: Number.isFinite(n) ? n : -1 };
  }
  if (process.platform === 'darwin') {
    const r = await runCmd('system_profiler SPUSBDataType 2>/dev/null | grep -c "Product ID:"', { maxBuffer: 2 * 1024 * 1024 });
    if (!r.ok) return { supported: true, count: -1 };
    const n = parseInt(r.stdout, 10);
    return { supported: true, count: Number.isFinite(n) ? n : -1 };
  }
  return { supported: false, count: -1 };
}

async function getSystemTheme() {
  if (process.platform === 'win32') {
    const r = await runCmd(
      'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v AppsUseLightTheme'
    );
    if (!r.ok) return '未检测';
    const m = r.stdout.match(/AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-fA-F]+)/);
    if (!m) return '未检测';
    return parseInt(m[1], 16) === 1 ? '浅色' : '深色';
  }
  if (process.platform === 'darwin') {
    const r = await runCmd('defaults read -g AppleInterfaceStyle 2>/dev/null');
    if (!r.ok || !r.stdout) return '浅色（默认）';
    return r.stdout.toLowerCase().includes('dark') ? '深色' : '浅色';
  }
  if (process.platform === 'linux') {
    const r = await runCmd('gsettings get org.gnome.desktop.interface color-scheme 2>/dev/null');
    if (!r.ok || !r.stdout) return '未检测';
    const v = r.stdout.replace(/'/g, '').toLowerCase();
    if (v.includes('dark')) return '深色';
    if (v.includes('light')) return '浅色';
    return r.stdout;
  }
  return '未支持';
}

/** @type {CollectorModule} */
module.exports = {
  id: 'advanced',
  category: CATEGORY.ADVANCED,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    try {
      const { source, displays } = await getDisplays();
      points.push(
        createDataPoint({
          id: 'advanced.displayCount',
          category: CATEGORY.ADVANCED,
          label: '显示器数量',
          value: displays.length,
          displayValue: `${displays.length} 台`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: source === 'systeminformation' ? 'si.graphics().displays.length' : 'electron.screen.getAllDisplays().length',
          explanation: '你的系统自报了当前接入的显示器数量。多显示器通常意味着工作站级的使用场景。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'advanced.displayCount',
          category: CATEGORY.ADVANCED,
          label: '显示器数量',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'si.graphics().displays.length',
          explanation: '我们没能读到显示器数量。',
        })
      );
    }

    try {
      const { displays, source } = await getDisplays();
      points.push(
        createDataPoint({
          id: 'advanced.displayInfo',
          category: CATEGORY.ADVANCED,
          label: '显示器分辨率与位置',
          value: displays.length,
          displayValue: displays.length > 0 ? formatDisplayList(displays) : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: source === 'systeminformation' ? 'si.graphics().displays[].resolutionX/Y/positionX/Y' : 'electron.screen.getAllDisplays()[].bounds',
          explanation: '你的系统自报了每台显示器的分辨率与坐标。多屏坐标能暴露你的物理布局——尽管它本身敏感度不高。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'advanced.displayInfo',
          category: CATEGORY.ADVANCED,
          label: '显示器分辨率与位置',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'si.graphics().displays[].resolutionX/Y/positionX/Y',
          explanation: '我们没能读到显示器信息。',
        })
      );
    }

    try {
      const { displays, source } = await getDisplays();
      points.push(
        createDataPoint({
          id: 'advanced.scaling',
          category: CATEGORY.ADVANCED,
          label: '显示器缩放比例',
          value: displays.length,
          displayValue: displays.length > 0 ? formatScaling(displays) : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: source === 'systeminformation' ? 'si.graphics().displays[].scalingFactor' : 'electron.screen.getAllDisplays()[].scaleFactor',
          explanation: '你的系统自报了每台显示器的缩放比例——比如 100%、150%。高 DPI 缩放常出现在 4K 屏或 Retina 屏上。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'advanced.scaling',
          category: CATEGORY.ADVANCED,
          label: '显示器缩放比例',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'si.graphics().displays[].scalingFactor',
          explanation: '我们没能读到缩放比例。',
        })
      );
    }

    try {
      const usb = await getUsbCount();
      const sourceApi =
        process.platform === 'linux'
          ? 'lsusb | wc -l'
          : process.platform === 'win32'
          ? 'Get-PnpDevice -Class USB,Hub'
          : process.platform === 'darwin'
          ? 'system_profiler SPUSBDataType'
          : 'unsupported';
      points.push(
        createDataPoint({
          id: 'advanced.usb',
          category: CATEGORY.ADVANCED,
          label: 'USB 设备数',
          value: usb.count,
          displayValue: !usb.supported
            ? '未支持'
            : usb.count >= 0
            ? `${usb.count} 个`
            : '需要管理员权限查看',
          sensitivity: SENSITIVITY.LOW,
          sourceApi,
          explanation:
            '你的系统自报了挂载的 USB 设备数量。Linux 走 lsusb，Windows 走 Get-PnpDevice，macOS 走 system_profiler——三套系统的探法各不相同。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'advanced.usb',
          category: CATEGORY.ADVANCED,
          label: 'USB 设备数',
          value: -1,
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'lsusb / Get-PnpDevice / system_profiler',
          explanation: '我们没能探测到 USB 设备。这条数据需要更高的权限。',
        })
      );
    }

    try {
      const theme = await getSystemTheme();
      points.push(
        createDataPoint({
          id: 'advanced.theme',
          category: CATEGORY.ADVANCED,
          label: '系统主题配色',
          value: theme,
          displayValue: theme,
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'win32'
              ? 'reg query HKCU\\...\\Themes\\Personalize /v AppsUseLightTheme'
              : process.platform === 'darwin'
              ? 'defaults read -g AppleInterfaceStyle'
              : 'gsettings get org.gnome.desktop.interface color-scheme',
          explanation: '你的系统自报了当前的颜色主题——浅色或深色。Windows 走注册表，macOS 走 defaults，Linux 走 gsettings。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'advanced.theme',
          category: CATEGORY.ADVANCED,
          label: '系统主题配色',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'reg query / defaults read / gsettings',
          explanation: '我们没能读到系统主题。',
        })
      );
    }

    return points;
  },
};
