(function () {
  const CATEGORY_LABELS = {
    hardware: '硬件配置',
    network: '网络',
    os: '操作系统',
    software: '软件',
    filesystem: '文件系统',
    processes: '进程',
    env: '环境变量',
    devtools: '开发工具',
    behavior: '行为',
    advanced: '高级',
  };

  const DEMO_DATA = [
    {
      id: 'sys.cpu.model',
      category: 'hardware',
      label: 'CPU 型号',
      value: 'Intel Core i7-12700H',
      displayValue: 'Intel Core i7-12700H · 14核 · 2.3GHz',
      sensitivity: 'low',
      sourceApi: 'os.cpus()[0].model',
      explanation: '你的处理器自报了型号——精确到步进版本。任何程序都能读到它，不需要任何权限。',
    },
    {
      id: 'sys.gpu.model',
      category: 'hardware',
      label: '显卡',
      value: 'NVIDIA RTX 3060',
      displayValue: 'NVIDIA GeForce RTX 3060 · 6GB VRAM',
      sensitivity: 'low',
      sourceApi: 'gpu',
      explanation: '你的显卡自报了型号。它暴露了你的设备具备图形运算力——也是设备指纹的一部分。',
    },
    {
      id: 'sys.memory.total',
      category: 'hardware',
      label: '内存',
      value: 34359738368,
      displayValue: '32 GB DDR4',
      sensitivity: 'low',
      sourceApi: 'os.totalmem()',
      explanation: '你的机器自报了内存总量。它暴露了设备的性能档次。',
    },
    {
      id: 'net.public_ip',
      category: 'network',
      label: '公网 IP',
      value: '203.0.113.42',
      displayValue: '203.0.113.42',
      sensitivity: 'high',
      sourceApi: 'https api',
      explanation: '这是你的设备在互联网上的出口。任何网站都能读到它，并据此把你定位到一座城市。',
    },
    {
      id: 'net.mac',
      category: 'network',
      label: 'MAC 地址',
      value: 'A4:83:E7:2C:91:0F',
      displayValue: 'A4:83:E7:2C:91:0F',
      sensitivity: 'high',
      sourceApi: 'os.networkInterfaces()',
      explanation: '你的网卡自报了硬件地址。厂商与批次都能反查出来——它是设备指纹里最强的标识符之一。',
    },
    {
      id: 'os.platform',
      category: 'os',
      label: '系统版本',
      value: 'win32',
      displayValue: 'Windows 11 Pro · 23H2 · 22631.3007',
      sensitivity: 'low',
      sourceApi: 'os.platform()',
      explanation: '你的系统自报了版本——精确到构建号。任何程序都能读到它。',
    },
    {
      id: 'os.hostname',
      category: 'os',
      label: '主机名',
      value: 'DESKTOP-WJH22',
      displayValue: 'DESKTOP-WJH22',
      sensitivity: 'medium',
      sourceApi: 'os.hostname()',
      explanation: '你给这台电脑起的名字。它可能含着你的身份或习惯——大多数程序都能读到它。',
    },
    {
      id: 'sw.runtime',
      category: 'software',
      label: '运行时',
      value: 'v20.11.0',
      displayValue: 'Node.js v20.11.0 · Electron 28.2.0',
      sensitivity: 'low',
      sourceApi: 'process.versions',
      explanation: '你的系统自报了本地运行时版本。它暴露你装过哪些开发工具。',
    },
    {
      id: 'fs.home',
      category: 'filesystem',
      label: '用户目录',
      value: 'C:\\Users\\wjh22',
      displayValue: 'C:\\Users\\wjh22',
      sensitivity: 'medium',
      sourceApi: 'os.homedir()',
      explanation: '你的系统自报了用户目录的路径。它暴露了你的账户名。',
    },
    {
      id: 'ps.top',
      category: 'processes',
      label: '运行进程',
      value: 287,
      displayValue: '287 个进程 · chrome.exe / WeChat.exe / Code.exe',
      sensitivity: 'medium',
      sourceApi: 'ps-list',
      explanation: '你的系统自报了正在运行的进程清单。它暴露了你此刻在做什么。',
    },
    {
      id: 'proc.app.wechat',
      category: 'processes',
      label: '微信',
      value: '微信',
      displayValue: '微信',
      sensitivity: 'high',
      sourceApi: 'tasklist / ps aux (match: wechat|weixin)',
      explanation: '你在用微信。你的社交圈、聊天记录、朋友圈——几乎你认识的每个人，都在它的通讯录里。',
      riskNote: '进程名直接暴露你此刻在用什么——任何同权限程序都能读到它。',
    },
  ];

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;' :
      c === '<' ? '&lt;' :
      c === '>' ? '&gt;' :
      c === '"' ? '&quot;' :
      '&#39;'
    );
  }

  var TCC_AFFECTED_IDS = {
    'net.wifi.ssid': true,
    'env.clipboard': true,
    'fs.desktop.count': true,
    'fs.downloads.count': true,
    'fs.documents.count': true,
  };

  function isDegradedValue(displayValue) {
    if (!displayValue || typeof displayValue !== 'string') return false;
    return displayValue.indexOf('未检测') !== -1 || displayValue.indexOf('需要权限') !== -1;
  }

  function buildExplanation(dataPoint) {
    var expl = dataPoint.explanation || '';
    if (TCC_AFFECTED_IDS[dataPoint.id] && isDegradedValue(dataPoint.displayValue)) {
      expl += ' 此项被系统隐私保护（如 macOS TCC）挡住了——未授权时读不到，与本应用无关。';
    }
    return expl;
  }

  function ensureTooltip() {
    let t = document.getElementById('source-api-tooltip');
    if (!t) {
      t = document.createElement('div');
      t.id = 'source-api-tooltip';
      t.className = 'source-api-tooltip';
      t.setAttribute('role', 'tooltip');
      document.body.appendChild(t);
    }
    return t;
  }

  function positionTooltip(e) {
    const t = ensureTooltip();
    const pad = 14;
    const w = t.offsetWidth || 160;
    const h = t.offsetHeight || 28;
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - pad;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - pad;
    if (x < 8) x = 8;
    if (y < 8) y = 8;
    t.style.left = x + 'px';
    t.style.top = y + 'px';
  }

  function bindSourceApiTooltip(card, dataPoint) {
    const api = dataPoint && dataPoint.sourceApi;
    if (!api) return;
    card.addEventListener('mouseenter', (e) => {
      const t = ensureTooltip();
      t.textContent = api;
      t.classList.add('is-visible');
      positionTooltip(e);
    });
    card.addEventListener('mousemove', positionTooltip);
    card.addEventListener('mouseleave', () => {
      const t = document.getElementById('source-api-tooltip');
      if (t) t.classList.remove('is-visible');
    });
  }

  function addDataPointCard(dataPoint) {
    const stream = document.getElementById('cards-stream');
    if (!stream || !dataPoint) return null;
    const card = document.createElement('article');
    card.className = 'data-card';
    card.setAttribute('data-id', dataPoint.id || '');

    const categoryLabel = CATEGORY_LABELS[dataPoint.category] || dataPoint.category || '';
    const labelPart = dataPoint.label ? ' · ' + dataPoint.label : '';
    const valueText = dataPoint.displayValue != null ? dataPoint.displayValue : dataPoint.value;

    let html =
      '<span class="data-card-category">' + escapeHtml(categoryLabel + labelPart) + '</span>' +
      '<div class="data-card-value">' + escapeHtml(valueText == null ? '' : valueText) + '</div>' +
      '<p class="data-card-explanation">' + escapeHtml(buildExplanation(dataPoint)) + '</p>';
    if (dataPoint.riskNote) {
      html += '<p class="data-card-risknote">' + escapeHtml(dataPoint.riskNote) + '</p>';
    }
    card.innerHTML = html;

    bindSourceApiTooltip(card, dataPoint);
    stream.appendChild(card);
    card.scrollIntoView({ behavior: 'smooth', block: 'end' });
    return card;
  }

  function initTccNotice() {
    const notice = document.getElementById('tcc-notice');
    if (!notice || notice.dataset.bound) return;
    const closeBtn = document.getElementById('tcc-notice-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        notice.classList.add('is-hidden');
      });
    }
    notice.dataset.bound = '1';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTccNotice);
  } else {
    initTccNotice();
  }

  window.ExposedData = { DEMO_DATA, CATEGORY_LABELS, addDataPointCard, escapeHtml };
})();
