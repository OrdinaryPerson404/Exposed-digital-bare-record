const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { runShell, buildPowershell } = require('../utils/exec');

async function getGraphics() {
  try {
    const si = require('systeminformation');
    return await si.graphics();
  } catch (e) {
    return null;
  }
}

function getElectronDisplays() {
  try {
    const { screen } = require('electron');
    return screen.getAllDisplays();
  } catch (e) {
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

async function getUsbCount() {
  if (process.platform === 'linux') {
    const r = await runShell('lsusb 2>/dev/null | wc -l');
    if (!r.ok) return { supported: true, count: -1 };
    const n = parseInt(r.stdout, 10);
    return { supported: true, count: Number.isFinite(n) ? n : -1 };
  }
  if (process.platform === 'win32') {
    const ps =
      "$ErrorActionPreference='SilentlyContinue';" +
      "(Get-PnpDevice -PresentOnly | Where-Object { $_.Class -eq 'USB' -or $_.Class -eq 'Hub' } | Measure-Object).Count";
    const r = await runShell(buildPowershell(ps), { maxBuffer: 2 * 1024 * 1024 });
    if (!r.ok) return { supported: true, count: -1 };
    const n = parseInt(r.stdout, 10);
    return { supported: true, count: Number.isFinite(n) ? n : -1 };
  }
  if (process.platform === 'darwin') {
    const r = await runShell('system_profiler SPUSBDataType 2>/dev/null | grep -c "Product ID:"', { maxBuffer: 2 * 1024 * 1024 });
    if (!r.ok) return { supported: true, count: -1 };
    const n = parseInt(r.stdout, 10);
    return { supported: true, count: Number.isFinite(n) ? n : -1 };
  }
  return { supported: false, count: -1 };
}

function detectDarkFromGtkConfig() {
  try {
    const p = path.join(os.homedir(), '.config', 'gtk-3.0', 'settings.ini');
    if (!fs.existsSync(p)) return null;
    const content = fs.readFileSync(p, 'utf8');
    const m = content.match(/gtk-application-prefer-dark-theme\s*=\s*(\w+)/i);
    if (m) return m[1].toLowerCase() === 'true' ? '深色' : '浅色';
    return null;
  } catch (e) {
    return null;
  }
}

async function getSystemTheme() {
  if (process.platform === 'win32') {
    const r = await runShell(
      'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v AppsUseLightTheme'
    );
    if (!r.ok) return '未检测';
    const m = r.stdout.match(/AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-fA-F]+)/);
    if (!m) return '未检测';
    return parseInt(m[1], 16) === 1 ? '浅色' : '深色';
  }
  if (process.platform === 'darwin') {
    const r = await runShell('defaults read -g AppleInterfaceStyle 2>/dev/null');
    if (!r.ok || !r.stdout) return '浅色（默认）';
    return r.stdout.toLowerCase().includes('dark') ? '深色' : '浅色';
  }
  if (process.platform === 'linux') {
    const r = await runShell('gsettings get org.gnome.desktop.interface color-scheme 2>/dev/null');
    if (r.ok && r.stdout) {
      const v = r.stdout.replace(/'/g, '').toLowerCase();
      if (v.includes('dark')) return '深色';
      if (v.includes('light')) return '浅色';
    }
    const kreadBin = fs.existsSync('/usr/bin/kreadconfig6') ? 'kreadconfig6' : 'kreadconfig5';
    const r2 = await runShell(
      kreadBin + ' --group "General" --key "ColorScheme" --file "' + path.join(os.homedir(), '.config', 'kdeglobals') + '" 2>/dev/null'
    );
    if (r2.ok && r2.stdout) {
      const v = r2.stdout.toLowerCase();
      if (v.includes('dark')) return '深色';
      if (v.includes('light') || v.includes('breeze')) return '浅色';
    }
    const r3 = await runShell('xfconf-query -c xsettings -p /gtk-theme-name 2>/dev/null');
    if (r3.ok && r3.stdout) {
      const v = r3.stdout.toLowerCase();
      if (v.includes('dark')) return '深色';
      return '浅色';
    }
    const gtk = detectDarkFromGtkConfig();
    if (gtk) return gtk;
    return '未检测';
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

    let displaysCache = null;
    async function getDisplaysCached() {
      if (!displaysCache) {
        displaysCache = await getDisplays();
      }
      return displaysCache;
    }

    try {
      const { source, displays } = await getDisplaysCached();
      points.push(
        createDataPoint({
          id: 'advanced.displayCount',
          category: CATEGORY.ADVANCED,
          label: '显示器数量',
          value: displays.length,
          displayValue: `${displays.length} 台`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: source === 'systeminformation' ? 'si.graphics().displays.length' : 'electron.screen.getAllDisplays().length',
          explanation: '显示器数量——你是单屏还是多屏？这些信息能推断你的工作场景。双屏的人，很可能在做设计或开发。',
        })
      );
    } catch (e) {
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
      const { displays, source } = await getDisplaysCached();
      points.push(
        createDataPoint({
          id: 'advanced.displayInfo',
          category: CATEGORY.ADVANCED,
          label: '显示器分辨率与位置',
          value: displays.length,
          displayValue: displays.length > 0 ? formatDisplayList(displays) : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: source === 'systeminformation' ? 'si.graphics().displays[].resolutionX/Y/positionX/Y' : 'electron.screen.getAllDisplays()[].bounds',
          explanation: '显示器分辨率与位置——你是 1080p 还是 4K？多屏坐标能暴露你的物理布局。双屏 4K 缩放 200% 的人，很可能在做设计或开发，而且设备较新。',
        })
      );
    } catch (e) {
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
      const { displays, source } = await getDisplaysCached();
      points.push(
        createDataPoint({
          id: 'advanced.scaling',
          category: CATEGORY.ADVANCED,
          label: '显示器缩放比例',
          value: displays.length,
          displayValue: displays.length > 0 ? formatScaling(displays) : '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: source === 'systeminformation' ? 'si.graphics().displays[].scalingFactor' : 'electron.screen.getAllDisplays()[].scaleFactor',
          explanation: '显示器缩放比例——比如 100%、150%。高 DPI 缩放常出现在 4K 屏或 Retina 屏上，暗示你的设备较新。',
        })
      );
    } catch (e) {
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
          explanation: 'USB 设备数量——插了几个 U 盘、外设。插着机械键盘、鼠标、外接网卡、U 盘——每个外设都是你工作模式的线索。',
        })
      );
    } catch (e) {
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
      const sourceApi =
        process.platform === 'win32'
          ? 'reg query HKCU\\...\\Themes\\Personalize /v AppsUseLightTheme'
          : process.platform === 'darwin'
          ? 'defaults read -g AppleInterfaceStyle'
          : 'gsettings / kreadconfig / xfconf-query / gtk-3.0 settings.ini';
      points.push(
        createDataPoint({
          id: 'advanced.theme',
          category: CATEGORY.ADVANCED,
          label: '系统主题配色',
          value: theme,
          displayValue: theme,
          sensitivity: SENSITIVITY.LOW,
          sourceApi,
          explanation: '系统主题配色（浅色/深色）——你的视觉偏好，也可能反映使用时间（晚上偏爱深色）。深色模式用户在程序员中占比极高。',
        })
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'advanced.theme',
          category: CATEGORY.ADVANCED,
          label: '系统主题配色',
          value: '',
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'reg query / defaults read / gsettings / kreadconfig / xfconf-query',
          explanation: '我们没能读到系统主题。',
        })
      );
    }

    return points;
  },
};
