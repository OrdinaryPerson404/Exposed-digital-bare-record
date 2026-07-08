'use strict';

const DIM_LABEL = {
  system: '系统',
  network: '网络',
  software: '软件',
  file: '文件',
  behavior: '行为',
};

const DIM_MAX = {
  system: 30,
  network: 30,
  software: 20,
  file: 10,
  behavior: 10,
};

const LEVELS = [
  { max: 30, level: 'low', label: '低暴露', color: '#6b8e5a' },
  { max: 60, level: 'medium', label: '中暴露', color: '#c4a882' },
  { max: 85, level: 'high', label: '高暴露', color: '#d4844a' },
  { max: 100, level: 'critical', label: '极高暴露', color: '#c84a4a' },
];

const DAY_SECONDS = 24 * 3600;
const GB_BYTES = 1024 * 1024 * 1024;

const PUBLIC_DNS = new Set([
  '8.8.8.8', '8.8.4.4',
  '1.1.1.1', '1.0.0.1',
  '9.9.9.9', '149.112.112.112',
  '208.67.222.222', '208.67.220.220',
  '114.114.114.114', '114.114.115.115',
  '223.5.5.5', '223.6.6.6',
  '119.29.29.29',
  '180.76.76.76',
]);

function getPoint(result, id) {
  if (!result || !result.modules) return null;
  for (const moduleId of Object.keys(result.modules)) {
    const points = result.modules[moduleId];
    if (!Array.isArray(points)) continue;
    for (const p of points) {
      if (p && p.id === id) return p;
    }
  }
  return null;
}

function getValue(result, id) {
  const p = getPoint(result, id);
  return p ? p.value : null;
}

function flattenValues(result) {
  const obj = {};
  if (!result || !result.modules) return obj;
  for (const moduleId of Object.keys(result.modules)) {
    const points = result.modules[moduleId];
    if (!Array.isArray(points)) continue;
    for (const p of points) {
      if (p && p.id) obj[p.id] = p.value;
    }
  }
  return obj;
}

function toNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = parseFloat(v);
    return Number.isNaN(n) ? 0 : n;
  }
  return 0;
}

function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (v == null) return false;
  if (typeof v === 'number') return v > 0;
  if (typeof v === 'string') return v.length > 0 && v !== '未检测' && v.toLowerCase() !== 'false';
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return false;
}

function isNonEmpty(v) {
  if (v == null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return Boolean(v);
}

function isDefaultHostname(h) {
  if (!h || typeof h !== 'string') return true;
  const s = h.trim();
  if (!s) return true;
  if (/^DESKTOP-[A-Z0-9]{4,}$/i.test(s)) return true;
  if (/^LAPTOP-/i.test(s)) return true;
  if (/^WIN-/i.test(s)) return true;
  if (s.toLowerCase() === 'localhost') return true;
  if (/^(MacBook|iMac|MacPro|Macmini|Mac)/i.test(s)) return true;
  if (/^(iPhone|iPod|iPad|android-)/i.test(s)) return true;
  return false;
}

function isPrivacyBrowser(b) {
  if (!b || typeof b !== 'string') return false;
  return /firefox|brave|tor|mullvad|librewolf/i.test(b);
}

function isPlaceholderSerial(v) {
  if (!v || typeof v !== 'string') return true;
  const s = v.trim();
  if (!s) return true;
  return /^(未检测|To be filled|TBD|N\/A|Not Applicable|Unknown|Default string|None|SerialNumber)/i.test(s);
}

const RULES = [
  {
    id: 'R-SYS-01',
    dimension: 'system',
    weight: 8,
    condition: (g) => toBool(g['fs.ssh.keys']),
    riskLabel: 'SSH 密钥存在',
    explanation: '你的 ~/.ssh 里有私钥文件。任何能读到它的程序，都等同于拿到了你的私钥。',
    suggestion: '给 SSH 密钥设一个强密码，用 ssh-agent 限定它能登录哪些主机。',
  },
  {
    id: 'R-SYS-02',
    dimension: 'system',
    weight: 8,
    condition: (g) => toBool(g['fs.aws.config']),
    riskLabel: 'AWS 配置存在',
    explanation: '你的 ~/.aws 目录存在。云凭证就在里面——它一旦泄露，就是灾难。',
    suggestion: '轮换 AWS 密钥，启用 MFA。临时凭证比长期密钥安全得多。',
  },
  {
    id: 'R-SYS-03',
    dimension: 'system',
    weight: 5,
    condition: (g) => toBool(g['fs.docker.config']),
    riskLabel: 'Docker 配置存在',
    explanation: '你的本机配置过 Docker。我们据此能推断你在做容器化开发或部署。',
    suggestion: '限制 docker.sock 的权限——容器逃逸常常从这里变成提权。',
  },
  {
    id: 'R-SYS-04',
    dimension: 'system',
    weight: 6,
    condition: (g) =>
      isNonEmpty(g['hw.cpu.model']) &&
      toNumber(g['hw.memory.total']) > 0 &&
      toNumber(g['hw.disk.total']) > 0,
    riskLabel: 'CPU+内存+硬盘组合可唯一锁定机型',
    explanation: '你的 CPU、内存、硬盘容量凑在一起——这个组合在全球范围内足以唯一锁定你的机型。',
    suggestion: '硬件指纹天然存在，没法隐藏。能做的是留意浏览器是否也泄露了同样的信息。',
  },
  {
    id: 'R-SYS-05',
    dimension: 'system',
    weight: 3,
    condition: (g) => !isDefaultHostname(g['hw.hostname']),
    riskLabel: '主机名含个人信息',
    explanation: '你的主机名不是出厂默认值。它可能含着姓名拼音或组织名。',
    suggestion: '把主机名改成通用名——别让它替你交出身份。',
  },
  {
    id: 'R-SYS-06',
    dimension: 'system',
    weight: 5,
    condition: (g) => !isPlaceholderSerial(g['hw.system.serial']),
    riskLabel: '设备序列号可读',
    explanation: '你的设备序列号可读。它是硬件的唯一标识。',
    suggestion: '序列号本身没法隐藏。留意你的保修和销售渠道是否绑定了真实身份。',
  },

  {
    id: 'R-NET-01',
    dimension: 'network',
    weight: 10,
    condition: (g) => isNonEmpty(g['net.ip.public']),
    riskLabel: '公网 IP 已暴露',
    explanation: '你的公网 IP 是 {ip}。任何网站都能读到它，配合时间戳可以把你定位到一座城市。',
    suggestion: '用 VPN 或代理藏起真实公网 IP。',
  },
  {
    id: 'R-NET-02',
    dimension: 'network',
    weight: 6,
    condition: (g) => isNonEmpty(g['net.mac']),
    riskLabel: 'MAC 地址可见',
    explanation: '你的网卡自报了 MAC 地址。在局域网里，它足以追踪到你的硬件。',
    suggestion: '开 MAC 随机化——现代系统已经默认这么做。',
  },
  {
    id: 'R-NET-03',
    dimension: 'network',
    weight: 6,
    condition: (g) => {
      const v = g['net.wifi.ssid'];
      return isNonEmpty(v) && v !== '未检测';
    },
    riskLabel: 'WiFi 名称非空',
    explanation: '你的 WiFi 名字非空。它可能含着家庭或公司名。',
    suggestion: '把 SSID 改成不含个人信息的通用名。',
  },
  {
    id: 'R-NET-04',
    dimension: 'network',
    weight: 4,
    condition: (g) => Array.isArray(g['net.listening.ports']) && g['net.listening.ports'].length > 10,
    riskLabel: '开放端口较多',
    explanation: '你的系统在监听不少端口。监听得越多，攻击面越大。',
    suggestion: '关掉不再用的后台服务和监听端口。',
  },
  {
    id: 'R-NET-05',
    dimension: 'network',
    weight: 4,
    condition: (g) => g['net.vpn'] === false,
    riskLabel: '未检测到 VPN',
    explanation: '我们没有检测到 VPN 接口。你的流量没在加密。',
    suggestion: '在不可信的网络里，开 VPN 把流量加密。',
  },
  {
    id: 'R-NET-06',
    dimension: 'network',
    weight: 2,
    condition: (g) => {
      const v = g['net.proxy'];
      if (!v || typeof v !== 'object') return true;
      return !v.http && !v.https;
    },
    riskLabel: '代理未设置',
    explanation: '你没有配置代理。你直连出去——真实 IP 暴露给每一个你访问的站点。',
    suggestion: '需要藏真实 IP 时，配一个代理。',
  },

  {
    id: 'R-SW-01',
    dimension: 'software',
    weight: 5,
    condition: (g) => toNumber(g['sw.installed.count']) > 100,
    riskLabel: '已安装软件数量偏多',
    explanation: '你的系统装了 100+ 软件。我们据此能推断你用它做什么。',
    suggestion: '清理长期不用的软件——少装一点，指纹就少一点。',
  },
  {
    id: 'R-SW-02',
    dimension: 'software',
    weight: 4,
    condition: (g) => toNumber(g['devtools.docker.containers']) > 5,
    riskLabel: '运行中容器较多',
    explanation: '你的系统在跑 5+ 个 Docker 容器。我们据此能推断你的开发和部署习惯。',
    suggestion: '停掉闲置的容器——减少暴露面。',
  },
  {
    id: 'R-SW-03',
    dimension: 'software',
    weight: 3,
    condition: (g) => isNonEmpty(g['devtools.node']) && isNonEmpty(g['devtools.python']),
    riskLabel: '开发者环境指纹独特',
    explanation: '你的系统同时装了 Node.js 和 Python。开发者的指纹很独特。',
    suggestion: '无需处理。留意开发工具的版本号本身也是指纹。',
  },
  {
    id: 'R-SW-04',
    dimension: 'software',
    weight: 4,
    condition: (g) => toNumber(g['fs.npm.global']) > 20,
    riskLabel: '全局 npm 包较多',
    explanation: '你的系统装了 20+ 个全局 npm 包。我们据此能推断你的技术栈。',
    suggestion: '清理不再用的全局 npm 包。',
  },
  {
    id: 'R-SW-05',
    dimension: 'software',
    weight: 4,
    condition: (g) => {
      const b = g['sw.default.browser'];
      if (!b || typeof b !== 'string') return false;
      return !isPrivacyBrowser(b);
    },
    riskLabel: '默认浏览器非隐私浏览器',
    explanation: '你的默认浏览器是 Chrome/Edge/Safari——不是 Firefox 配隐私插件那种。',
    suggestion: '换 Firefox + uBlock Origin，或 Brave 这类隐私优先的浏览器。',
  },

  {
    id: 'R-FILE-01',
    dimension: 'file',
    weight: 3,
    condition: (g) => toNumber(g['fs.desktop.count']) > 50,
    riskLabel: '桌面文件过多',
    explanation: '你的桌面上有 50+ 个文件。文件越多，含敏感文档的概率越高。',
    suggestion: '整理桌面，敏感文档挪进加密目录。',
  },
  {
    id: 'R-FILE-02',
    dimension: 'file',
    weight: 3,
    condition: (g) => toNumber(g['fs.userdir.sizes']) > 10 * GB_BYTES,
    riskLabel: '用户目录过大',
    explanation: '你的用户目录（桌面+下载+文档）合计 10GB+。',
    suggestion: '清理下载目录里的大文件和安装包。',
  },
  {
    id: 'R-FILE-03',
    dimension: 'file',
    weight: 2,
    condition: (g) => toBool(g['fs.gitconfig']),
    riskLabel: 'Git 配置存在',
    explanation: '你的 ~/.gitconfig 存在。它含着你的用户名和邮箱。',
    suggestion: '检查 git config 是否暴露了真实姓名和邮箱。',
  },
  {
    id: 'R-FILE-04',
    dimension: 'file',
    weight: 2,
    condition: (g) => toNumber(g['env.custom']) > 5,
    riskLabel: '自定义环境变量多',
    explanation: '你的环境里有 5+ 个自定义变量。它们之中可能藏着密钥。',
    suggestion: '把密钥挪进 .env 文件或密钥管理器——别让它长期驻留在 env 里。',
  },

  {
    id: 'R-BEH-01',
    dimension: 'behavior',
    weight: 4,
    condition: (g) => toNumber(g['env.clipboard']) > 0,
    riskLabel: '剪贴板非空',
    explanation: '你的剪贴板非空。它可能正缓存着你刚复制的密码或 OTP。',
    suggestion: '用完剪贴板里的敏感内容，立即清空。',
  },
  {
    id: 'R-BEH-02',
    dimension: 'behavior',
    weight: 3,
    condition: (g) => toNumber(g['behavior.shellHistory']) > 1000,
    riskLabel: 'Shell 历史较长',
    explanation: '你的 Shell 历史超过 1000 行。我们据此能推断你的使用习惯。',
    suggestion: '定期清 shell 历史。输敏感命令前加一个空格——它不会进历史。',
  },
  {
    id: 'R-BEH-03',
    dimension: 'behavior',
    weight: 3,
    condition: (g) => toNumber(g['hw.uptime']) > 7 * DAY_SECONDS,
    riskLabel: '系统长时间未重启',
    explanation: '你的系统已经 7+ 天没重启。安全更新还没装上。',
    suggestion: '定期重启，让安全更新生效。',
  },
  {
    id: 'R-BEH-04',
    dimension: 'behavior',
    weight: 1,
    condition: (g) => toNumber(g['behavior.keyPresses']) > 50,
    riskLabel: '应用使用中',
    explanation: '你在窗口里按了不少键。行为数据正在累积。',
    suggestion: '无需处理。行为数据只在本地，没有上传。',
  },

  {
    id: 'R-SYS-07',
    dimension: 'system',
    weight: 3,
    condition: (g) => {
      const v = g['hw.gpu.model'];
      return isNonEmpty(v) && v !== '未检测';
    },
    riskLabel: 'GPU 型号可读',
    explanation: '你的 GPU 型号可读。配合 CPU，能进一步锁定你的机型。',
    suggestion: '无。硬件指纹项，没法隐藏。',
  },

  {
    id: 'R-NET-07',
    dimension: 'network',
    weight: 3,
    condition: (g) => {
      const dns = g['net.dns'];
      if (!Array.isArray(dns)) return false;
      return dns.some((s) => typeof s === 'string' && PUBLIC_DNS.has(s.trim()));
    },
    riskLabel: '使用公共 DNS',
    explanation: '你的 DNS 是公共 DNS（如 8.8.8.8 / 114.114.114.114）。你的查询可以被服务商记录。',
    suggestion: '考虑换加密 DNS（DoH/DoT）——查询就不会被第三方记下。',
  },

  {
    id: 'R-SW-06',
    dimension: 'software',
    weight: 2,
    condition: (g) => isNonEmpty(g['devtools.git']),
    riskLabel: 'Git 已安装',
    explanation: '你的系统装了 Git。开发者的特征很明显。',
    suggestion: '无。信息项——这是开发者特征。',
  },

  {
    id: 'R-FILE-05',
    dimension: 'file',
    weight: 3,
    condition: (g) => toNumber(g['fs.npm.global']) > 50,
    riskLabel: '全局 npm 包数量多',
    explanation: '你的全局 npm 包 50+。技术栈暴露得很明显。',
    suggestion: '定期清不用的全局包，用项目级依赖替代全局安装。',
  },

  {
    id: 'R-BEH-05',
    dimension: 'behavior',
    weight: 4,
    condition: (g) => toNumber(g['hw.uptime']) > 30 * DAY_SECONDS,
    riskLabel: '系统超长时间未重启',
    explanation: '你的系统已经 30+ 天没重启。内存碎片化了，安全更新也没装上。',
    suggestion: '尽快重启——让安全更新生效，把内存释放掉。',
  },
  {
    id: 'R-SW-07',
    dimension: 'software',
    weight: 4,
    condition: (g) => {
      let count = 0;
      for (const key of Object.keys(g)) {
        if (key.startsWith('proc.app.')) count++;
      }
      return count >= 3;
    },
    riskLabel: '运行中的常用软件被识别',
    explanation: '你的系统自报了你在用 {appCount} 个已知软件。组合起来，它们能拼出你的数字生活全貌。',
    suggestion: '无需处理。你用的软件本身就是你的指纹——留意它们的隐私设置。',
  },
];

function evalRules(result) {
  const g = flattenValues(result);
  const hit = [];
  for (const rule of RULES) {
    let ok = false;
    try {
      ok = Boolean(rule.condition(g));
    } catch (e) {
      ok = false;
    }
    if (ok) hit.push(rule);
  }
  return hit;
}

function buildRadar(hit) {
  const radar = { system: 0, network: 0, software: 0, file: 0, behavior: 0 };
  for (const r of hit) {
    if (Object.prototype.hasOwnProperty.call(radar, r.dimension)) {
      radar[r.dimension] += r.weight;
    }
  }
  for (const k of Object.keys(radar)) {
    radar[k] = Math.min(radar[k], DIM_MAX[k]);
  }
  return radar;
}

function levelOf(score) {
  for (const lv of LEVELS) {
    if (score <= lv.max) return lv;
  }
  return LEVELS[LEVELS.length - 1];
}

function fillExplanation(tpl, result) {
  if (!tpl || typeof tpl !== 'string') return tpl || '';
  return tpl
    .replace(/\{ip\}/g, () => {
      const v = getValue(result, 'net.ip.public');
      return v ? String(v) : '未检测';
    })
    .replace(/\{appCount\}/g, () => {
      const g = flattenValues(result);
      let count = 0;
      for (const key of Object.keys(g)) {
        if (key.startsWith('proc.app.')) count++;
      }
      return String(count);
    });
}

function buildTopRisks(hit, result) {
  const ctx = {
    ssh: hit.some((r) => r.id === 'R-SYS-01'),
    aws: hit.some((r) => r.id === 'R-SYS-02'),
    cpuMemDiskCombo: hit.some((r) => r.id === 'R-SYS-04'),
    publicIp: hit.some((r) => r.id === 'R-NET-01'),
  };
  const skipIds = new Set();
  const candidates = [];

  if (ctx.publicIp) {
    candidates.push({
      dimension: DIM_LABEL.network,
      label: '公网 IP 已暴露',
      detail: '可把你定位到一座城市',
      weight: 10,
    });
    skipIds.add('R-NET-01');
  }
  if (ctx.ssh && ctx.aws) {
    candidates.push({
      dimension: DIM_LABEL.system,
      label: 'SSH + AWS 配置共存',
      detail: '云凭证一旦泄露，就是灾难',
      weight: 16,
    });
    skipIds.add('R-SYS-01');
    skipIds.add('R-SYS-02');
  }
  if (ctx.cpuMemDiskCombo) {
    candidates.push({
      dimension: DIM_LABEL.system,
      label: 'CPU+内存+硬盘组合',
      detail: '全球范围内可唯一锁定机型',
      weight: 6,
    });
    skipIds.add('R-SYS-04');
  }

  for (const r of hit) {
    if (skipIds.has(r.id)) continue;
    candidates.push({
      dimension: DIM_LABEL[r.dimension],
      label: r.riskLabel,
      detail: fillExplanation(r.explanation, result),
      weight: r.weight,
    });
  }

  candidates.sort((a, b) => b.weight - a.weight);
  return candidates.slice(0, 3).map((c, i) => ({
    rank: i + 1,
    dimension: c.dimension,
    label: c.label,
    detail: c.detail,
  }));
}

function buildSuggestions(hit) {
  const priorityIds = [
    'R-NET-01',
    'R-SYS-01',
    'R-SYS-02',
    'R-BEH-01',
    'R-NET-05',
    'R-SYS-04',
    'R-FILE-04',
    'R-BEH-02',
  ];
  const ordered = [...hit].sort((a, b) => {
    const ai = priorityIds.indexOf(a.id);
    const bi = priorityIds.indexOf(b.id);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return b.weight - a.weight;
  });
  const seen = new Set();
  const out = [];
  for (const r of ordered) {
    if (seen.has(r.suggestion)) continue;
    seen.add(r.suggestion);
    out.push(r.suggestion);
  }
  return out;
}

function buildProgressBar(score) {
  const barLen = 28;
  const filled = Math.round((score / 100) * barLen);
  return '█'.repeat(filled) + '░'.repeat(barLen - filled);
}

function buildMarkdown(report) {
  const { score, levelLabel, radar, topRisks, hitRules, suggestions } = report;
  const lines = [];
  lines.push('# 你的数字暴露速览');
  lines.push('');
  lines.push(`## 总评分：${score}/100（${levelLabel}）`);
  lines.push(`${buildProgressBar(score)} ${score}%`);
  lines.push('');
  lines.push('## 五维度雷达图');
  lines.push(
    `（数据：系统指纹 ${radar.system}/30、网络 ${radar.network}/30、软件 ${radar.software}/20、文件 ${radar.file}/10、行为 ${radar.behavior}/10）`
  );
  lines.push('');
  lines.push('## 最能锁定你身份的数据 Top 3');
  if (topRisks.length === 0) {
    lines.push('（未命中高风险规则）');
  } else {
    topRisks.forEach((r) => {
      const detail = r.detail ? ` — ${r.detail}` : '';
      lines.push(`${r.rank}. [${r.dimension}] ${r.label}${detail}`);
    });
  }
  lines.push('');
  lines.push('## 命中规则明细');
  if (hitRules.length === 0) {
    lines.push('（无命中规则）');
  } else {
    hitRules.forEach((r) => {
      lines.push(`- ${r.id} ${r.riskLabel} (+${r.weight})`);
    });
  }
  lines.push('');
  lines.push('## 改善建议');
  if (suggestions.length === 0) {
    lines.push('（暂无建议）');
  } else {
    suggestions.forEach((s, i) => {
      lines.push(`${i + 1}. ${s}`);
    });
  }
  lines.push('');
  lines.push('---');
  lines.push('本报告由本地规则引擎生成。它没有发起任何网络请求。');
  return lines.join('\n');
}

function generateReport(collectResult) {
  const hit = evalRules(collectResult || {});
  const radar = buildRadar(hit);
  const sumWeight = hit.reduce((s, r) => s + r.weight, 0);
  const score = Math.min(100, 30 + sumWeight);
  const lv = levelOf(score);
  const topRisks = buildTopRisks(hit, collectResult || {});
  const hitRules = hit.map((r) => ({
    id: r.id,
    dimension: r.dimension,
    weight: r.weight,
    riskLabel: r.riskLabel,
  }));
  const suggestions = buildSuggestions(hit);

  const report = {
    score,
    level: lv.level,
    color: lv.color,
    radar,
    radarMax: { ...DIM_MAX },
    topRisks,
    hitRules,
    suggestions,
  };
  report.markdown = buildMarkdown({
    score,
    levelLabel: lv.label,
    radar,
    topRisks,
    hitRules,
    suggestions,
  });
  return report;
}

if (require.main === module) {
  const sample = {
    schemaVersion: 1,
    collectedAt: Date.now(),
    platform: process.platform,
    modules: {
      hardware: [
        { id: 'hw.hostname', value: 'DESKTOP-ABC1234' },
        { id: 'hw.cpu.model', value: 'Intel i7-12700K' },
        { id: 'hw.memory.total', value: 34359738368 },
        { id: 'hw.disk.total', value: 512000000000 },
        { id: 'hw.uptime', value: 8 * DAY_SECONDS },
        { id: 'hw.system.serial', value: 'PF0XYZ123' },
      ],
      network: [
        { id: 'net.ip.public', value: null },
        { id: 'net.mac', value: 'AA:BB:CC:DD:EE:FF' },
        { id: 'net.wifi.ssid', value: 'HomeWifi' },
        {
          id: 'net.listening.ports',
          value: [80, 443, 22, 3000, 5000, 8080, 8443, 9000, 3306, 5432, 6379, 27017],
        },
        { id: 'net.vpn', value: false },
        { id: 'net.proxy', value: { http: null, https: null, noProxy: null } },
      ],
      filesystem: [
        { id: 'fs.desktop.count', value: 60 },
        { id: 'fs.downloads.count', value: 100 },
        { id: 'fs.userdir.sizes', value: 15 * GB_BYTES },
        { id: 'fs.gitconfig', value: true },
        { id: 'fs.ssh.keys', value: true },
        { id: 'fs.aws.config', value: true },
        { id: 'fs.docker.config', value: true },
        { id: 'fs.npm.global', value: 25 },
      ],
      software: [
        { id: 'sw.installed.count', value: 150 },
        { id: 'sw.default.browser', value: 'Chrome' },
      ],
      devtools: [
        { id: 'devtools.node', value: 'v18.0.0' },
        { id: 'devtools.python', value: 'Python 3.11' },
        { id: 'devtools.docker.containers', value: 8 },
      ],
      env: [
        { id: 'env.clipboard', value: 128 },
        { id: 'env.custom', value: 7 },
      ],
      behavior: [
        { id: 'behavior.shellHistory', value: 1500 },
        { id: 'behavior.keyPresses', value: 80 },
      ],
    },
  };

  const r = generateReport(sample);
  console.log(r.markdown);
  console.log('\n--- 结构化对象（除 markdown）---');
  const { markdown, ...rest } = r;
  console.log(JSON.stringify(rest, null, 2));
}

module.exports = {
  generateReport,
  getPoint,
  getValue,
  flattenValues,
  evalRules,
  RULES,
  DIM_MAX,
  DIM_LABEL,
};
