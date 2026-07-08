const os = require('os');
const util = require('util');
const exec = util.promisify(require('child_process').exec);
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');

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

function buildPowershell(cmd) {
  return 'powershell -NoProfile -NonInteractive -Command "' + cmd.replace(/"/g, '`"') + '"';
}

function parseMemUsageK(rawField) {
  if (!rawField) return 0;
  const digits = rawField.replace(/[^\d]/g, '');
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

async function listProcesses() {
  const platform = process.platform;
  if (platform === 'win32') {
    try {
      const { stdout } = await exec('tasklist /fo csv /nh', {
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
      });
      const rows = [];
      for (const line of stdout.split(/\r?\n/)) {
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
    } catch {
      return [];
    }
  }
  try {
    const cmd = platform === 'darwin' ? 'ps aux' : 'ps aux';
    const { stdout } = await exec(cmd, { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    const lines = stdout.split(/\r?\n/).filter((l) => l.trim());
    const header = lines.shift() || '';
    const cols = header.trim().split(/\s+/);
    const userIdx = Math.max(0, cols.indexOf('USER'));
    const cmdIdx = Math.max(0, cols.indexOf('COMMAND'));
    const memIdx = Math.max(0, cols.indexOf('%MEM'));
    const cpuIdx = Math.max(0, cols.indexOf('%CPU'));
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
      });
    }
    return rows;
  } catch {
    return [];
  }
}

async function getTotalProcessCount() {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await exec('tasklist /fo csv /nh | find /c /v ""', { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
      const n = parseInt(stdout.trim(), 10);
      if (Number.isFinite(n)) return n;
    } catch {
      // fallback below
    }
    try {
      const { stdout } = await exec(buildPowershell('(Get-Process).Count'), { windowsHide: true });
      const n = parseInt(stdout.trim(), 10);
      if (Number.isFinite(n)) return n;
    } catch {
      return null;
    }
    return null;
  }
  try {
    const { stdout } = await exec('ps aux | wc -l', { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
    const n = parseInt(stdout.trim(), 10);
    if (Number.isFinite(n)) return Math.max(0, n - 1);
  } catch {
    return null;
  }
  return null;
}

async function getUserProcessCount() {
  const user = os.userInfo().username;
  if (process.platform === 'win32') {
    try {
      const { stdout } = await exec(`tasklist /fi "USERNAME eq ${user}" /fo csv /nh`, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
      const lines = stdout.split(/\r?\n/).filter((l) => l.trim());
      return lines.length;
    } catch {
      return null;
    }
  }
  try {
    const { stdout } = await exec(`ps -U ${user} -u ${user} | wc -l`, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
    const n = parseInt(stdout.trim(), 10);
    if (Number.isFinite(n)) return Math.max(0, n - 1);
  } catch {
    return null;
  }
  return null;
}

function topNByMemory(rows, n = 5) {
  if (process.platform === 'win32') {
    return [...rows]
      .sort((a, b) => b.memK - a.memK)
      .slice(0, n)
      .map((r) => `${r.name} (${Math.round((r.memK / 1024) * 10) / 10} MB)`);
  }
  return [...rows]
    .sort((a, b) => b.memPct - a.memPct)
    .slice(0, n)
    .map((r) => `${r.name.split(/\s+/)[0] || r.name} (${r.memPct}%)`);
}

function topNByCpu(rows, n = 5) {
  if (process.platform === 'darwin' || process.platform === 'win32') {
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
          explanation: '你的系统自报了当前运行的进程总数。它反映了系统负载的规模。',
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
          explanation: '你的系统自报了以你身份运行的进程数。它可以暴露你实际活动的程序规模。',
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
          explanation: '你的系统自报了占用内存最高的 5 个进程。进程名会泄露你此刻在用什么应用、打开什么文件、做什么工作。',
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
          displayValue: top === null ? 'macOS/Windows 不支持，已降级' : top.length > 0 ? top.join(' | ') : '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: process.platform === 'linux' ? 'ps aux --sort=-%cpu | head -6' : 'unsupported',
          explanation: '你的系统自报了占用 CPU 最高的 5 个进程——仅在 Linux 下完整支持，macOS/Windows 降级跳过。',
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
          explanation: '你的系统自报了 chrome、edge、firefox、safari 等浏览器相关进程的数量。浏览器通常多进程并行。',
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
          explanation: '你的系统自报了 VSCode、IntelliJ、Terminal、cmd、powershell、iTerm 等开发工具相关进程的数量。',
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
          explanation: '你的系统自报了 node、python、python3 解释器相关进程的数量。它可以暴露你的开发语言偏好。',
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
