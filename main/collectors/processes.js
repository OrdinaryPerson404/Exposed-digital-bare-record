const os = require('os');
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const { buildPowershell, runShell, runFile, isValidUsername } = require('../utils/exec');

const BROWSER_PATTERNS = ['chrome', 'msedge', 'firefox', 'safari', 'edge', 'chromium', 'brave'];
const IDE_PATTERNS = ['code', 'idea', 'vscode', 'terminal', 'cmd', 'powershell', 'iterm', 'cursor', 'sublime', 'atom'];
const RUNTIME_PATTERNS = ['node', 'python', 'python3'];

const KNOWN_APPS = [
  { slug: 'chrome', name: 'Chrome', patterns: ['chrome'], exclude: ['chromium', 'chromedriver', 'brave'],
    text: '你在用 Chrome。你访问的每一个网站、存的每一个密码、浏览历史——都在它的 profile 里。' },
  { slug: 'edge', name: 'Edge', patterns: ['msedge'],
    text: '你在用 Edge。微软知道你的浏览习惯——它和你的系统账号绑在一起。' },
  { slug: 'firefox', name: 'Firefox', patterns: ['firefox'],
    text: '你在用 Firefox。它本身比 Chrome 更尊重隐私——但你装的插件仍然在读你的页面。' },
  { slug: 'safari', name: 'Safari', patterns: ['safari'],
    text: '你在用 Safari。你的浏览记录和 iCloud 同步在一起——苹果替你存着。' },
  { slug: 'brave', name: 'Brave', patterns: ['brave'],
    text: '你在用 Brave。它拦了广告——但你的浏览习惯仍在被记录。' },
  { slug: 'wechat', name: '微信', patterns: ['wechat', 'weixin'],
    text: '你在用微信。你的社交圈、聊天记录、朋友圈——几乎你认识的每个人，都在它的通讯录里。' },
  { slug: 'qq', name: 'QQ', patterns: ['qq'], exclude: ['qqmusic', 'qqbrowser', 'qqdoc', 'qqinternational'],
    text: '你在用 QQ。你的社交关系链、群聊记录——腾讯都替你存着。' },
  { slug: 'wxwork', name: '企业微信', patterns: ['wxwork', 'wework'],
    text: '你在用企业微信。你的公司通讯录、工作聊天——都在腾讯的企业服务里。' },
  { slug: 'dingtalk', name: '钉钉', patterns: ['dingtalk', 'dingding', 'dingtalkapp'],
    text: '你在用钉钉。你的工作单位、同事关系、打卡记录——都在它手里。' },
  { slug: 'feishu', name: '飞书', patterns: ['feishu', 'lark'],
    text: '你在用飞书。你的组织架构、文档协作、日程安排——都在字节手里。' },
  { slug: 'telegram', name: 'Telegram', patterns: ['telegram'],
    text: '你在用 Telegram。内容是端到端加密的——但你的在线状态和联系人列表，对服务器是可见的。' },
  { slug: 'discord', name: 'Discord', patterns: ['discord'],
    text: '你在用 Discord。你加入的服务器、语音频道——暴露了你的游戏圈和兴趣社区。' },
  { slug: 'slack', name: 'Slack', patterns: ['slack'],
    text: '你在用 Slack。你的工作协作、频道订阅——暴露了你的团队和项目。' },
  { slug: 'vscode', name: 'VSCode', patterns: ['code.exe', 'code helper', 'vscode', 'code -'],
    exclude: [' vscode', 'codec', 'encode', 'barcode'],
    text: '你在用 VSCode。你打开的项目、装的插件、工作区设置——都在它的 config 里。' },
  { slug: 'intellij', name: 'IntelliJ IDEA', patterns: ['idea', 'intellij'],
    exclude: ['ideal', 'ideaing'],
    text: '你在用 IntelliJ IDEA。你的项目结构、Git 仓库、代码索引——都被它扫过一遍。' },
  { slug: 'cursor', name: 'Cursor', patterns: ['cursor'],
    exclude: ['cursorxp', 'cursortheme'],
    text: '你在用 Cursor。你的代码正在被 AI 读取——它知道你在写什么。' },
  { slug: 'sublime', name: 'Sublime Text', patterns: ['sublime'],
    text: '你在用 Sublime Text。' },
  { slug: 'vim', name: 'Vim/Neovim', patterns: ['nvim', 'vim.exe', '/vim', 'gvim'],
    text: '你在用 Vim/Neovim。你的配置文件暴露了你的编辑习惯——资深开发者的标志。' },
  { slug: 'figma', name: 'Figma', patterns: ['figma'],
    text: '你在用 Figma。你的设计文件、团队协作——全在云端。' },
  { slug: 'photoshop', name: 'Photoshop', patterns: ['photoshop'],
    text: '你在用 Photoshop。' },
  { slug: 'sketch', name: 'Sketch', patterns: ['sketch'],
    exclude: ['sketchup'],
    text: '你在用 Sketch。macOS 上的设计师——你的设计文件存在本地或 iCloud。' },
  { slug: 'notion', name: 'Notion', patterns: ['notion'],
    text: '你在用 Notion。你的笔记、数据库、工作流——全部存在它的云端。' },
  { slug: 'obsidian', name: 'Obsidian', patterns: ['obsidian'],
    text: '你在用 Obsidian。你的笔记在本地——至少这些没有上传到云端。' },
  { slug: 'steam', name: 'Steam', patterns: ['steam'],
    exclude: ['steamvr'],
    text: '你在用 Steam。你玩什么游戏、玩多久、在哪个区服——V 社都记着。' },
  { slug: 'spotify', name: 'Spotify', patterns: ['spotify'],
    text: '你在用 Spotify。你听什么歌、什么时候听——都在它的推荐算法里。' },
  { slug: 'netease_music', name: '网易云音乐', patterns: ['cloudmusic'],
    text: '你在用网易云。你的歌单、听歌记录——暴露了你的音乐品味和情绪。' },
  { slug: 'qqmusic', name: 'QQ音乐', patterns: ['qqmusic'],
    text: '你在用 QQ音乐。你的听歌记录——腾讯替你存着。' },
  { slug: '1password', name: '1Password', patterns: ['1password', 'onepassword'],
    text: '你在用 1Password。你所有的密码都在它里面——它一旦被攻破，你全部账号一起沦陷。' },
  { slug: 'bitwarden', name: 'Bitwarden', patterns: ['bitwarden'],
    text: '你在用 Bitwarden。你的密码库加密存在本地——主密码是唯一的钥匙。' },
  { slug: 'todesk', name: 'ToDesk', patterns: ['todesk'],
    text: '你在用 ToDesk。你的设备可以被远程控制——谁拿到它的会话，就能操作你的电脑。' },
  { slug: 'sunlogin', name: '向日葵远程控制', patterns: ['sunlogin', 'oray'],
    text: '你在用向日葵。你的设备可以被远程控制。' },
  { slug: 'teamviewer', name: 'TeamViewer', patterns: ['teamviewer'],
    text: '你在用 TeamViewer。你的设备可以被远程控制——会话 ID 和密码一旦泄露，别人就能连进来。' },
  { slug: 'docker', name: 'Docker Desktop', patterns: ['docker desktop', 'dockerdesktop', 'com.docker'],
    text: '你在用 Docker Desktop。它的后台进程正在运行——你的容器和镜像都在它的管理下。' },
  { slug: 'vmware', name: 'VMware', patterns: ['vmware', 'vmnet'],
    text: '你在用 VMware。你在跑虚拟机——可能是为了测试，也可能是为了隔离。' },
  { slug: 'zoom', name: 'Zoom', patterns: ['zoom'],
    exclude: ['zoominfo'],
    text: '你在用 Zoom。你的会议记录、参会者列表——都在它的云端。' },
  { slug: 'wemeet', name: '腾讯会议', patterns: ['wemeet', 'wemeetapp'],
    text: '你在用腾讯会议。你的会议历史——腾讯替你存着。' },
  { slug: 'navicat', name: 'Navicat', patterns: ['navicat'],
    text: '你在用 Navicat。你的数据库连接信息——主机、端口、账号——可能存在它的配置里。' },
  { slug: 'datagrip', name: 'DataGrip', patterns: ['datagrip'],
    text: '你在用 DataGrip。JetBrains 的数据库工具——你的连接配置在它的 config 里。' },
  { slug: 'obs', name: 'OBS Studio', patterns: ['obs64', 'obs.exe', '/obs'],
    text: '你在用 OBS。你在录屏或直播——你的画面正在被捕捉。' },
  { slug: 'postman', name: 'Postman', patterns: ['postman'],
    text: '你在用 Postman。你的 API 请求历史、环境变量——可能含着 token 和密钥。' },
];

function matchApp(rows, app) {
  const patterns = app.patterns.map((p) => p.toLowerCase());
  const excludes = (app.exclude || []).map((p) => p.toLowerCase());
  for (const r of rows) {
    const name = (r.name || '').toLowerCase();
    if (!name) continue;
    if (excludes.some((p) => name.includes(p))) continue;
    if (patterns.some((p) => name.includes(p))) return true;
  }
  return false;
}

function recognizeApps(rows) {
  const found = [];
  for (const app of KNOWN_APPS) {
    if (matchApp(rows, app)) found.push(app);
  }
  return found;
}

function parseMemUsageK(rawField) {
  if (!rawField) return 0;
  const text = String(rawField).trim();
  const unitMatch = text.match(/([kmgb]+)/i);
  const unit = unitMatch ? unitMatch[1].toUpperCase() : 'K';
  const digits = text.replace(/[^\d]/g, '');
  const n = parseInt(digits, 10);
  if (!Number.isFinite(n)) return 0;
  switch (unit) {
    case 'K':
    case 'KB':
      return n;
    case 'M':
    case 'MB':
      return n * 1024;
    case 'G':
    case 'GB':
      return n * 1024 * 1024;
    default:
      return n;
  }
}

async function listProcesses() {
  const platform = process.platform;
  if (platform === 'win32') {
    const r = await runFile('tasklist', ['/fo', 'csv', '/nh'], { maxBuffer: 8 * 1024 * 1024 });
    if (!r.ok) return [];
    const rows = [];
    for (const line of r.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const cells = trimmed.match(/("[^"]*"|[^,]*)(?:,|$)/g) || [];
      const clean = cells.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, ''));
      if (clean.length < 5) continue;
      rows.push({
        name: clean[0],
        pid: clean[1],
        user: clean[2] || '',
        memK: parseMemUsageK(clean[4]),
      });
    }
    return rows;
  }
  const r = await runFile('ps', ['aux'], { maxBuffer: 8 * 1024 * 1024 });
  if (!r.ok) return [];
  const lines = r.stdout.split(/\r?\n/).filter((l) => l.trim());
  const header = lines.shift() || '';
  const cols = header.trim().toLowerCase().split(/\s+/);
  const userIdx = Math.max(0, cols.indexOf('user'));
  const cmdIdx = Math.max(0, cols.indexOf('command'));
  const memIdx = Math.max(0, cols.indexOf('%mem'));
  const cpuIdx = Math.max(0, cols.indexOf('%cpu'));
  const rssIdx = Math.max(0, cols.indexOf('rss'));
  const rows = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < Math.max(userIdx, cmdIdx, memIdx, cpuIdx) + 1) continue;
    const cmdParts = parts.slice(cmdIdx);
    rows.push({
      name: cmdParts.join(' '),
      user: parts[userIdx] || '',
      memPct: parseFloat(parts[memIdx]) || 0,
      cpuPct: parseFloat(parts[cpuIdx]) || 0,
      rssKb: rssIdx >= 0 ? (parseInt(parts[rssIdx], 10) || 0) : 0,
    });
  }
  return rows;
}

async function getTotalProcessCount() {
  if (process.platform === 'win32') {
    const r = await runShell(buildPowershell('(Get-Process).Count'), { maxBuffer: 4 * 1024 * 1024 });
    if (r.ok) {
      const n = parseInt(r.stdout, 10);
      if (Number.isFinite(n)) return n;
    }
    return null;
  }
  const r = await runFile('ps', ['aux'], { maxBuffer: 8 * 1024 * 1024 });
  if (!r.ok) return null;
  const lines = r.stdout.split(/\r?\n/).filter((l) => l.trim());
  return Math.max(0, lines.length - 1);
}

async function getUserProcessCount() {
  const user = os.userInfo().username;
  if (!isValidUsername(user)) return null;
  if (process.platform === 'win32') {
    const r = await runFile('tasklist', ['/fi', `USERNAME eq ${user}`, '/fo', 'csv', '/nh'], {
      maxBuffer: 4 * 1024 * 1024,
    });
    if (!r.ok) return null;
    const lines = r.stdout.split(/\r?\n/).filter((l) => l.trim());
    return lines.length;
  }
  const r = await runFile('ps', ['-U', user, '-u', user], { maxBuffer: 4 * 1024 * 1024 });
  if (!r.ok) return null;
  const lines = r.stdout.split(/\r?\n/).filter((l) => l.trim());
  return Math.max(0, lines.length - 1);
}

function formatBytes(mb) {
  if (mb >= 1024) return (Math.round((mb / 1024) * 10) / 10) + ' GB';
  return (Math.round(mb * 10) / 10) + ' MB';
}

function topNByMemory(rows, n = 5) {
  if (process.platform === 'win32') {
    return [...rows]
      .sort((a, b) => b.memK - a.memK)
      .slice(0, n)
      .map((r) => `${r.name} (${formatBytes(r.memK / 1024)})`);
  }
  return [...rows]
    .sort((a, b) => (b.rssKb || 0) - (a.rssKb || 0))
    .slice(0, n)
    .map((r) => `${r.name.split(/\s+/)[0] || r.name} (${formatBytes((r.rssKb || 0) / 1024)})`);
}

function topNByCpu(rows, n = 5) {
  if (process.platform === 'win32') {
    return null;
  }
  return [...rows]
    .sort((a, b) => b.cpuPct - a.cpuPct)
    .slice(0, n)
    .map((r) => `${r.name.split(/\s+/)[0] || r.name} (${r.cpuPct}%)`);
}

function countMatches(rows, patterns) {
  const lower = patterns.map((p) => p.toLowerCase());
  let count = 0;
  for (const r of rows) {
    const name = (r.name || '').toLowerCase();
    if (lower.some((p) => name.includes(p))) count++;
  }
  return count;
}

/** @type {CollectorModule} */
module.exports = {
  id: 'processes',
  category: CATEGORY.PROCESSES,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    const rows = await listProcesses();

    try {
      const total = await getTotalProcessCount();
      points.push(
        createDataPoint({
          id: 'proc.total',
          category: CATEGORY.PROCESSES,
          label: '总进程数',
          value: total,
          displayValue: total === null ? '未检测' : `${total} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'win32'
              ? 'tasklist | find /c /v ""'
              : 'ps aux | wc -l',
          explanation: '当前总进程数——系统忙碌程度。总进程 300+ 说明你可能开着很多后台服务；用户进程 100+ 说明你自己的活动很多。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.total',
          category: CATEGORY.PROCESSES,
          label: '总进程数',
          value: null,
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux',
          explanation: '总进程数没有读到。',
        })
      );
    }

    try {
      const userCount = await getUserProcessCount();
      points.push(
        createDataPoint({
          id: 'proc.user',
          category: CATEGORY.PROCESSES,
          label: '当前用户进程数',
          value: userCount,
          displayValue: userCount === null ? '未检测' : `${userCount} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi:
            process.platform === 'win32'
              ? 'tasklist /fi "USERNAME eq %USERNAME%"'
              : 'ps -U $USER | wc -l',
          explanation: '属于你的进程数——系统忙碌程度。用户进程 100+ 说明你自己的活动很多，可能同时开着 IDE、浏览器和聊天软件。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.user',
          category: CATEGORY.PROCESSES,
          label: '当前用户进程数',
          value: null,
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist /fi USERNAME / ps -U $USER',
          explanation: '当前用户进程数没有读到。',
        })
      );
    }

    try {
      const top = topNByMemory(rows, 5);
      points.push(
        createDataPoint({
          id: 'proc.top.mem',
          category: CATEGORY.PROCESSES,
          label: '最耗内存 Top 5 进程',
          value: top,
          displayValue: top.length > 0 ? top.join(' | ') : '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi:
            process.platform === 'win32'
              ? 'tasklist /fo csv (sort by Mem Usage)'
              : 'ps aux --sort=-%mem | head -6',
          explanation: '占用内存最多的 5 个进程——它们通常是浏览器、IDE、聊天软件等，进程名直接暴露你正在使用哪些应用。Chrome 占了 8GB，说明你开着几十个标签页；VSCode 占了 2GB，说明你在写大项目。',
          riskNote: '进程名是高度敏感的信息——它可以用来推断你此刻在做什么。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.top.mem',
          category: CATEGORY.PROCESSES,
          label: '最耗内存 Top 5 进程',
          value: [],
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'tasklist / ps aux',
          explanation: '内存排行没有读到。',
        })
      );
    }

    try {
      const top = topNByCpu(rows, 5);
      points.push(
        createDataPoint({
          id: 'proc.top.cpu',
          category: CATEGORY.PROCESSES,
          label: '最耗 CPU Top 5 进程',
          value: top,
          displayValue: top === null ? 'Windows 不支持，已降级' : top.length > 0 ? top.join(' | ') : '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: process.platform === 'win32' ? 'unsupported' : 'ps aux --sort=-%cpu | head -6',
          explanation: '占用 CPU 最多的 5 个进程——可能反映你正在编译或渲染。node 进程占满 CPU，可能在跑构建或服务；ffmpeg 占满 CPU，可能在转码视频。',
          riskNote: '进程名是高度敏感的信息——它可以用来推断你此刻在做什么。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.top.cpu',
          category: CATEGORY.PROCESSES,
          label: '最耗 CPU Top 5 进程',
          value: null,
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'ps aux --sort=-%cpu',
          explanation: 'CPU 排行没有读到。',
        })
      );
    }

    try {
      const n = countMatches(rows, BROWSER_PATTERNS);
      points.push(
        createDataPoint({
          id: 'proc.browsers',
          category: CATEGORY.PROCESSES,
          label: '浏览器进程数',
          value: n,
          displayValue: `${n} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux (filter chrome|msedge|firefox|safari)',
          explanation: '浏览器进程数量——你开了多少网页。30 个浏览器进程，说明你是个重度多标签用户。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.browsers',
          category: CATEGORY.PROCESSES,
          label: '浏览器进程数',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux (filter)',
          explanation: '浏览器进程没有过滤出来。',
        })
      );
    }

    try {
      const n = countMatches(rows, IDE_PATTERNS);
      points.push(
        createDataPoint({
          id: 'proc.ide',
          category: CATEGORY.PROCESSES,
          label: '终端 / IDE 进程数',
          value: n,
          displayValue: `${n} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux (filter code|idea|terminal|cmd|powershell|iTerm)',
          explanation: 'IDE/终端进程数量——你正在写代码吗？多个 IDE 窗口和终端，说明你正在多项目开发。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.ide',
          category: CATEGORY.PROCESSES,
          label: '终端 / IDE 进程数',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux (filter)',
          explanation: 'IDE/终端进程没有过滤出来。',
        })
      );
    }

    try {
      const n = countMatches(rows, RUNTIME_PATTERNS);
      points.push(
        createDataPoint({
          id: 'proc.runtimes',
          category: CATEGORY.PROCESSES,
          label: 'Node / Python 进程数',
          value: n,
          displayValue: `${n} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux (filter node|python|python3)',
          explanation: 'Node/Python 运行时进程数量——你跑着什么样的后端或脚本。Python 进程说明你在搞数据或 AI，Node 进程说明你在搞 Web 后端。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'proc.runtimes',
          category: CATEGORY.PROCESSES,
          label: 'Node / Python 进程数',
          value: 0,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'tasklist / ps aux (filter)',
          explanation: '运行时进程没有过滤出来。',
        })
      );
    }

    try {
      const apps = recognizeApps(rows);
      for (const app of apps) {
        points.push(
          createDataPoint({
            id: 'proc.app.' + app.slug,
            category: CATEGORY.PROCESSES,
            label: app.name,
            value: app.name,
            displayValue: app.name,
            sensitivity: SENSITIVITY.HIGH,
            sourceApi: 'tasklist / ps aux (match: ' + app.patterns.join('|') + ')',
            explanation: app.text,
            riskNote: '进程名直接暴露你此刻在用什么——任何同权限程序都能读到它。',
          })
        );
      }
    } catch {
      // 识别失败则跳过
    }

    return points;
  },
};
