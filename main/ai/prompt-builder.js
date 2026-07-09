'use strict';

const SENSITIVITY_HIGH = 'high';
const MASKED_PLACEHOLDER = '[用户没有共享此项]';
const NO_IDENTIFIER_NOTE =
  '用户没有共享任何可识别标识符。请基于非标识性指标分析。';

const GROUPS = [
  {
    id: 'system',
    label: '系统信息',
    fields: [
      { ids: ['hw.hostname'], label: '主机名' },
      { ids: ['os.name'], label: '操作系统' },
      { ids: ['hw.uptime'], label: '运行时间' },
      { ids: ['hw.cpu.model'], label: 'CPU' },
      { ids: ['hw.memory.total', 'hw.memory.usage'], label: '内存', composite: 'memory' },
      { ids: ['hw.disk.used', 'hw.disk.usage'], label: '硬盘', composite: 'disk' },
      { ids: ['hw.gpu.model'], label: 'GPU' },
      { ids: ['hw.system.serial'], label: '设备序列号' },
    ],
  },
  {
    id: 'network',
    label: '网络',
    fields: [
      { ids: ['net.ip.local'], label: '内网 IP' },
      { ids: ['net.ip.public'], label: '公网 IP' },
      { ids: ['net.mac'], label: 'MAC 地址' },
      { ids: ['net.wifi.ssid'], label: 'WiFi SSID' },
      { ids: ['net.listening.ports'], label: '监听端口' },
    ],
  },
  {
    id: 'software',
    label: '软件环境',
    fields: [
      { ids: ['sw.installed.count'], label: '已安装软件数' },
      { ids: ['sw.default.browser'], label: '默认浏览器' },
      { ids: ['devtools.docker.containers'], label: 'Docker 容器' },
      { ids: ['devtools.node', 'devtools.python'], label: '运行时', composite: 'runtime' },
    ],
  },
  {
    id: 'filesystem',
    label: '文件系统',
    fields: [
      { ids: ['fs.desktop.count'], label: '桌面文件' },
      { ids: ['fs.ssh.keys'], label: 'SSH 密钥存在' },
      { ids: ['fs.gitconfig'], label: 'Git 配置存在' },
      { ids: ['fs.npm.global'], label: 'npm 全局包' },
    ],
  },
  {
    id: 'processes',
    label: '进程',
    fields: [
      { ids: ['proc.total'], label: '总进程数' },
      { ids: ['proc.top.mem'], label: '最耗内存进程' },
    ],
  },
  {
    id: 'behavior',
    label: '行为',
    fields: [
      { ids: ['behavior.dwellTime'], label: '你已在此停留' },
      { ids: ['behavior.mouseMoves'], label: '鼠标移动' },
      { ids: ['behavior.keyPresses'], label: '按键' },
    ],
  },
];

const COMPOSITE_RENDERERS = {
  memory(pointMap, consentState) {
    const total = pointMap.get('hw.memory.total');
    const usage = pointMap.get('hw.memory.usage');
    const totalStr = isChecked(consentState, 'hw.memory.total') && total ? displayOf(total) : MASKED_PLACEHOLDER;
    const usageStr = isChecked(consentState, 'hw.memory.usage') && usage ? displayOf(usage) : MASKED_PLACEHOLDER;
    return `${usageStr} 使用率 / 总量 ${totalStr}`;
  },
  disk(pointMap, consentState) {
    const used = pointMap.get('hw.disk.used');
    const usage = pointMap.get('hw.disk.usage');
    const usedStr = isChecked(consentState, 'hw.disk.used') && used ? displayOf(used) : MASKED_PLACEHOLDER;
    const usageStr = isChecked(consentState, 'hw.disk.usage') && usage ? displayOf(usage) : MASKED_PLACEHOLDER;
    return `${usedStr}（${usageStr}）`;
  },
  runtime(pointMap, consentState) {
    const node = pointMap.get('devtools.node');
    const python = pointMap.get('devtools.python');
    const nodeStr = isChecked(consentState, 'devtools.node') && node ? displayOf(node) : MASKED_PLACEHOLDER;
    const pythonStr = isChecked(consentState, 'devtools.python') && python ? displayOf(python) : MASKED_PLACEHOLDER;
    return `Node ${nodeStr} / Python ${pythonStr}`;
  },
};

function buildPointMap(collectResult) {
  const map = new Map();
  if (!collectResult || !collectResult.modules) return map;
  for (const moduleId of Object.keys(collectResult.modules)) {
    const points = collectResult.modules[moduleId];
    if (!Array.isArray(points)) continue;
    for (const p of points) {
      if (p && p.id) map.set(p.id, p);
    }
  }
  return map;
}

function isChecked(consentState, id) {
  return Boolean(consentState && consentState[id] === true);
}

const MAX_FIELD_LEN = 300;
const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions?/gi,
  /disregard\s+(?:the\s+)?above/gi,
  /(?:^|\n)\s*(?:system|assistant|user)\s*:/gi,
  /(?:^|\n)\s*#\s*(?:系统|助手|用户)\s*[:：]/g,
  /```/g,
];

function sanitizeForPrompt(raw) {
  let s = String(raw);
  s = s.replace(/[\r\n\t]/g, ' ');
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  for (const re of INJECTION_PATTERNS) {
    s = s.replace(re, '[已过滤]');
  }
  if (s.length > MAX_FIELD_LEN) {
    s = s.slice(0, MAX_FIELD_LEN) + '…';
  }
  return s;
}

function displayOf(point) {
  if (!point) return '未检测';
  const dv = point.displayValue;
  if (dv == null || dv === '') return '未检测';
  return sanitizeForPrompt(dv);
}

function renderField(field, pointMap, consentState) {
  const primaryId = field.ids[0];
  if (!isChecked(consentState, primaryId)) return MASKED_PLACEHOLDER;
  if (field.composite && COMPOSITE_RENDERERS[field.composite]) {
    return COMPOSITE_RENDERERS[field.composite](pointMap, consentState);
  }
  return displayOf(pointMap.get(primaryId));
}

function anyHighSensitivityChecked(pointMap, consentState) {
  for (const [id, point] of pointMap) {
    if (point.sensitivity === SENSITIVITY_HIGH && isChecked(consentState, id)) {
      return true;
    }
  }
  return false;
}

function groupHasAnyChecked(group, consentState) {
  return group.fields.some((f) => isChecked(consentState, f.ids[0]));
}

function buildOutputFormat() {
  return [
    '请按以下格式输出报告：',
    '',
    '# 你的数字暴露深度分析',
    '',
    '## 总评分：XX/100',
    '总评分 0~100，基于已共享字段的可识别性（能否锁定个人身份）、敏感性（数据本身的私密程度）、唯一性（配置组合的稀有度）综合评估。请在评分后用一句话说明评分依据。',
    '',
    '## 最能锁定你身份的数据 Top 3',
    '1. ... 为什么这个最危险',
    '2. ...',
    '3. ...',
    '',
    '## 数据分类概览',
    '- 系统指纹（高/中/低）',
    '- 位置与网络（高/中/低）',
    '- 软件习惯（高/中/低）',
    '- 行为模式（高/中/低）',
    '',
    '## 从这些数据里能看出什么',
    '（基于你已经共享的数据）',
    '',
    '## 改善建议',
    '1. 你可以做什么',
    '2. 你可以用什么工具',
    '3. 你应该注意什么',
    '',
    '输出约束：',
    '- 报告字数控制在 800~1200 字',
    '- 不要使用"似乎"/"可能"等模糊措辞，要么基于数据断言，要么标注"基于现有数据无法判断"',
    '- 改善建议必须具体可执行，不要泛泛而谈"注意安全"',
    '- 用冷静、第二人称的语调——直接称"你"和"你的设备"。设备像在主动自报数据，不要戏剧化，不要感叹。点名技术时平铺直叙（如"这项技术叫做 X。不需要任何权限。"）。用破折号做旁白。收尾克制留白。',
  ];
}

function buildPrompt(collectResult, consentState) {
  const pointMap = buildPointMap(collectResult);
  const consent = consentState || {};
  const lines = [];

  lines.push('你是一名资深的网络安全与隐私保护分析师，擅长从系统数据中识别身份指纹与暴露风险。');
  lines.push('以下是用户的电脑自报的系统信息——用户已经逐项同意共享这些字段。');
  lines.push('请用冷静、陈述式、第二人称的语调写报告——直接称"你"和"你的设备"。设备像在主动自报数据，不要戏剧化，不要感叹。点名技术时平铺直叙（如"这项技术叫做 X。不需要任何权限。"）。用破折号做旁白。收尾克制留白。');
  lines.push('');
  lines.push('标注 [用户没有共享此项] 的字段表示用户选择不共享——不要推断它的值，也不要在报告中提到这个字段被屏蔽了。基于已经共享的字段分析即可。');
  lines.push('');

  if (!anyHighSensitivityChecked(pointMap, consent)) {
    lines.push(NO_IDENTIFIER_NOTE);
    lines.push('');
  }

  const maskedGroups = [];
  for (const group of GROUPS) {
    if (!groupHasAnyChecked(group, consent)) {
      maskedGroups.push(group.label);
      continue;
    }
    lines.push(`【${group.label}】`);
    for (const field of group.fields) {
      const val = renderField(field, pointMap, consent);
      lines.push(`- ${field.label}：${val}`);
    }
    lines.push('');
  }

  const recognizedApps = [];
  for (const [id, point] of pointMap) {
    if (id.startsWith('proc.app.') && isChecked(consent, id)) {
      recognizedApps.push({ name: sanitizeForPrompt(point.value), text: sanitizeForPrompt(point.explanation) });
    }
  }
  if (recognizedApps.length > 0) {
    lines.push('【识别到的应用】');
    lines.push('用户的系统正在运行以下软件——每个都暴露了一面用户的数字生活：');
    for (const app of recognizedApps) {
      lines.push(`- ${app.name}：${app.text}`);
    }
    lines.push('');
  }

  if (maskedGroups.length > 0) {
    lines.push(`注：以下分组用户没有共享：${maskedGroups.join('、')}`);
    lines.push('');
  }

  lines.push.apply(lines, buildOutputFormat());
  return lines.join('\n');
}

module.exports = {
  buildPrompt,
  buildPointMap,
  anyHighSensitivityChecked,
  sanitizeForPrompt,
  GROUPS,
  MASKED_PLACEHOLDER,
  NO_IDENTIFIER_NOTE,
};
