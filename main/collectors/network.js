const os = require('os');
const fs = require('fs');
const { promisify } = require('util');
const { exec } = require('child_process');
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const si = require('systeminformation');

const execAsync = promisify(exec);
const readFileAsync = promisify(fs.readFile);

function isMacZero(mac) {
  return !mac || mac === '00:00:00:00:00:00';
}

function getHostsPath() {
  return process.platform === 'win32'
    ? 'C:\\Windows\\System32\\drivers\\etc\\hosts'
    : '/etc/hosts';
}

async function readDnsServers() {
  try {
    const ifaces = await si.networkInterfaces();
    const dnsSet = new Set();
    for (const iface of ifaces) {
      if (Array.isArray(iface.dns)) {
        iface.dns.forEach((d) => d && dnsSet.add(d));
      } else if (iface.dns) {
        dnsSet.add(iface.dns);
      }
    }
    if (dnsSet.size > 0) {
      return Array.from(dnsSet);
    }
  } catch (e) {
    // fall through to platform-specific
  }

  if (process.platform === 'win32') {
    const { stdout } = await execAsync('ipconfig /all', { maxBuffer: 1024 * 1024 });
    const dns = [];
    const seen = new Set();
    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/DNS\s*Servers?\s*[:.]\s*(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/i);
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        dns.push(m[1]);
      }
    }
    return dns;
  }

  if (process.platform === 'darwin') {
    const { stdout } = await execAsync('scutil --dns', { maxBuffer: 1024 * 1024 });
    const dns = [];
    const seen = new Set();
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.match(/nameserver\[\d+\]\s*:\s*(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        dns.push(m[1]);
      }
    }
    return dns;
  }

  if (process.platform === 'linux') {
    const content = await readFileAsync('/etc/resolv.conf', 'utf8');
    const dns = [];
    const seen = new Set();
    for (const line of content.split(/\r?\n/)) {
      const m = line.match(/^\s*nameserver\s+(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        dns.push(m[1]);
      }
    }
    return dns;
  }

  return [];
}

async function readListeningPorts() {
  let stdout = '';
  if (process.platform === 'win32') {
    const res = await execAsync('netstat -ano', { maxBuffer: 2 * 1024 * 1024 });
    stdout = res.stdout;
  } else {
    try {
      const res = await execAsync('ss -tln', { maxBuffer: 2 * 1024 * 1024 });
      stdout = res.stdout;
    } catch (e) {
      const res = await execAsync('netstat -tln', { maxBuffer: 2 * 1024 * 1024 });
      stdout = res.stdout;
    }
  }

  const ports = [];
  const seen = new Set();
  for (const line of stdout.split(/\r?\n/)) {
    const m = line.match(/[:\s](\d{1,5})\s+(?:LISTEN(?:ING)?|\*)\b/i);
    if (m) {
      const port = parseInt(m[1], 10);
      if (port > 0 && port <= 65535 && !seen.has(port)) {
        seen.add(port);
        ports.push(port);
      }
    }
  }
  return ports.sort((a, b) => a - b);
}

/** @type {CollectorModule} */
module.exports = {
  id: 'network',
  category: CATEGORY.NETWORK,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    const rawInterfaces = os.networkInterfaces();
    const ifaceNames = Object.keys(rawInterfaces);

    const ifaceSummary = ifaceNames.map((name) => name).join(', ') || '无';

    points.push(
      createDataPoint({
        id: 'net.interfaces.list',
        category: CATEGORY.NETWORK,
        label: '网络接口列表',
        value: ifaceNames,
        displayValue: ifaceSummary,
        sensitivity: SENSITIVITY.MEDIUM,
        sourceApi: 'os.networkInterfaces()',
        explanation: '你的网络接口列表——物理网卡、虚拟网卡、环回接口都在里面。每个接口都是你设备连接世界的一扇门。',
      }),
    );

    const ipv4List = [];
    const ipv6List = [];
    for (const name of ifaceNames) {
      for (const addr of rawInterfaces[name] || []) {
        if (addr.internal) continue;
        if (addr.family === 'IPv4') ipv4List.push(addr.address);
        else if (addr.family === 'IPv6') ipv6List.push(addr.address);
      }
    }
    const primaryIpv4 = ipv4List[0] || null;
    const localIpDisplay = ipv4List.length > 0 ? ipv4List.join(', ') : '未检测';

    points.push(
      createDataPoint({
        id: 'net.ip.local',
        category: CATEGORY.NETWORK,
        label: '本机内网 IP',
        value: primaryIpv4,
        displayValue: localIpDisplay,
        sensitivity: SENSITIVITY.HIGH,
        sourceApi: 'os.networkInterfaces()[*].address (filtered)',
        explanation: '你的内网 IP 地址——它告诉同一网络下的所有设备你在哪个位置，办公室工位还是家里的房间。192.168.1.x 和 10.0.x.x 往往对应不同的网络规模。',
        riskNote: '内网 IP 暴露了网段的形状。配合其他信息，可以用来横向探测你的设备。',
      }),
    );

    points.push(
      createDataPoint({
        id: 'net.ip.public',
        category: CATEGORY.NETWORK,
        label: '公网 IP',
        value: null,
        displayValue: '本地模式不请求',
        sensitivity: SENSITIVITY.HIGH,
        sourceApi: 'rule-engine (route inference)',
        explanation: '公网 IP 是你的设备在互联网上的出口。本应用没有去查询它——查询本身就会把你的存在泄露给第三方。',
        riskNote: '我们没有请求公网 IP。规则引擎只基于路由表推断——大多数应用会直接查，而查询本身就会告诉第三方你在线。',
      }),
    );

    const macEntries = [];
    for (const name of ifaceNames) {
      for (const addr of rawInterfaces[name] || []) {
        if (addr.internal) continue;
        if (isMacZero(addr.mac)) continue;
        macEntries.push({ iface: name, mac: addr.mac });
      }
    }
    const macDisplay =
      macEntries.length > 0
        ? macEntries.map((m) => `${m.iface}: ${m.mac}`).join(', ')
        : '未检测';

    points.push(
      createDataPoint({
        id: 'net.mac',
        category: CATEGORY.NETWORK,
        label: 'MAC 地址',
        value: macEntries,
        displayValue: macDisplay,
        sensitivity: SENSITIVITY.HIGH,
        sourceApi: 'os.networkInterfaces()[*].mac',
        explanation: '你的 MAC 地址——这是出厂时烧录在网卡上的硬件地址，永不改变。重装系统、换 IP 都无法隐藏。它比任何软件 ID 都更持久。',
        riskNote: 'MAC 地址可跨网络追踪你的设备——这项技术叫做 MAC 追踪，不需要任何权限。部分系统已随机化以缓解它。',
      }),
    );

    try {
      let ssid = null;
      try {
        const conns = await si.wifiConnections();
        if (Array.isArray(conns) && conns.length > 0 && conns[0].ssid) {
          ssid = conns[0].ssid;
        }
      } catch (e) {
        // try wifiNetworks as fallback
      }
      if (!ssid) {
        try {
          const nets = await si.wifiNetworks();
          if (Array.isArray(nets) && nets.length > 0 && nets[0].ssid) {
            ssid = nets[0].ssid;
          }
        } catch (e) {
          // give up gracefully
        }
      }

      points.push(
        createDataPoint({
          id: 'net.wifi.ssid',
          category: CATEGORY.NETWORK,
          label: '当前 WiFi SSID',
          value: ssid,
          displayValue: ssid || '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'systeminformation.wifiConnections()',
          explanation: '你连接的 WiFi 名称（SSID）——可能是"公司 Wi-Fi"或"家庭网络"，直接暴露你的活动场所。"GoogleGuest"说明你在 Google 园区，"Starbucks WiFi"说明你在咖啡店。',
          riskNote: 'SSID 可能暴露你的家庭或公司名称。配合地理位置，可以用来识别你是谁。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'net.wifi.ssid',
          category: CATEGORY.NETWORK,
          label: '当前 WiFi SSID',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'systeminformation.wifiConnections()',
          explanation: '你的设备没有自报无线网络名称——要么读取失败，要么没连 WiFi。',
        }),
      );
    }

    try {
      const siInterfaces = await si.networkInterfaces();
      const defaultIface = Array.isArray(siInterfaces)
        ? siInterfaces.find((i) => i.default) || siInterfaces[0]
        : null;
      const gateway = defaultIface && defaultIface.gateway ? defaultIface.gateway : null;

      points.push(
        createDataPoint({
          id: 'net.gateway',
          category: CATEGORY.NETWORK,
          label: '默认网关',
          value: gateway,
          displayValue: gateway || '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.networkInterfaces().gateway',
          explanation: '你的默认网关——勾勒出你的网络拓扑。它和 DNS 服务器一起，甚至能推断你用哪家运营商。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'net.gateway',
          category: CATEGORY.NETWORK,
          label: '默认网关',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.networkInterfaces()',
          explanation: '默认网关没有读到——可能需要管理员权限。',
        }),
      );
    }

    try {
      const dnsServers = await readDnsServers();
      const dnsDisplay = dnsServers.length > 0 ? dnsServers.join(', ') : '未检测';

      points.push(
        createDataPoint({
          id: 'net.dns',
          category: CATEGORY.NETWORK,
          label: 'DNS 服务器',
          value: dnsServers,
          displayValue: dnsDisplay,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.networkInterfaces().dns / platform CLI',
          explanation: '你的 DNS 服务器——勾勒出你的网络拓扑，甚至能推断你用哪家运营商。114.114.114.114 和 8.8.8.8 的偏好也透露了你的网络习惯。',
          riskNote: 'DNS 服务器的选择影响解析可信度与隐私——部分 DNS 会记录你的每一次查询。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'net.dns',
          category: CATEGORY.NETWORK,
          label: 'DNS 服务器',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'platform DNS CLI',
          explanation: 'DNS 服务器没有读到。',
        }),
      );
    }

    try {
      let online = false;
      let latencyMs = null;
      try {
        latencyMs = await si.inetLatency('8.8.8.8');
        online = typeof latencyMs === 'number' && latencyMs >= 0;
      } catch (e) {
        online = false;
      }
      const display = online ? `在线（延迟 ${latencyMs} ms）` : '离线 / 无法检测';

      points.push(
        createDataPoint({
          id: 'net.connection.status',
          category: CATEGORY.NETWORK,
          label: '网络连接状态',
          value: online,
          displayValue: display,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'systeminformation.inetLatency()',
          explanation: '你的网络连接状态和延迟——在线还是离线？快还是慢？延迟 5ms 说明你在局域网内，100ms 说明你可能跨洲访问。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'net.connection.status',
          category: CATEGORY.NETWORK,
          label: '网络连接状态',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'systeminformation.inetLatency()',
          explanation: '网络连通性没有测出来。',
        }),
      );
    }

    const httpProxy = process.env.HTTP_PROXY || process.env.http_proxy || '';
    const httpsProxy = process.env.HTTPS_PROXY || process.env.https_proxy || '';
    const noProxy = process.env.NO_PROXY || process.env.no_proxy || '';
    const proxyParts = [];
    if (httpProxy) proxyParts.push(`HTTP: ${httpProxy}`);
    if (httpsProxy) proxyParts.push(`HTTPS: ${httpsProxy}`);
    if (noProxy) proxyParts.push(`NO_PROXY: ${noProxy}`);
    const proxyDisplay = proxyParts.length > 0 ? proxyParts.join(', ') : '未设置';

    points.push(
      createDataPoint({
        id: 'net.proxy',
        category: CATEGORY.NETWORK,
        label: '代理设置',
        value: { http: httpProxy || null, https: httpsProxy || null, noProxy: noProxy || null },
        displayValue: proxyDisplay,
        sensitivity: SENSITIVITY.MEDIUM,
        sourceApi: 'process.env.HTTP_PROXY / HTTPS_PROXY',
        explanation: '你的代理设置——是不是用了代理？是企业代理还是私人翻墙工具？http_proxy 变量里的域名有时直接暴露你的公司或组织。',
      }),
    );

    try {
      const hostsContent = await readFileAsync(getHostsPath(), 'utf8');
      const lines = hostsContent.split(/\r?\n/);
      let entryCount = 0;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith('#')) continue;
        if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\s+\S+/.test(trimmed) || /^[0-9a-fA-F:]+\s+\S+/.test(trimmed)) {
          entryCount++;
        }
      }

      points.push(
        createDataPoint({
          id: 'net.hosts.entries',
          category: CATEGORY.NETWORK,
          label: 'hosts 文件条目数',
          value: entryCount,
          displayValue: `${entryCount} 条`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readFile(hosts)',
          explanation: '你的 hosts 文件条目数——你有没有手动屏蔽过某些网站或自定义域名解析？大量条目可能意味着你在做本地开发或网络过滤。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'net.hosts.entries',
          category: CATEGORY.NETWORK,
          label: 'hosts 文件条目数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readFile(hosts)',
          explanation: 'hosts 文件没有读到——可能是权限限制。',
        }),
      );
    }

    try {
      const ports = await readListeningPorts();
      const portDisplay = ports.length > 0 ? `${ports.length} 个端口: ${ports.slice(0, 20).join(', ')}${ports.length > 20 ? ' …' : ''}` : '未检测到监听端口';

      points.push(
        createDataPoint({
          id: 'net.listening.ports',
          category: CATEGORY.NETWORK,
          label: '监听端口',
          value: ports,
          displayValue: portDisplay,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'netstat / ss',
          explanation: '你正在监听哪些端口——暴露了你后台运行的服务，比如本地数据库（3306、5432）、开发服务器（3000、8080）、远程控制（5900、3389）。这些端口列表直接勾勒出你的技术栈。',
          riskNote: '开放端口是攻击面扫描的常用目标——这项技术叫做端口扫描，不需要任何权限。大多数设备都开着几个本不需要的端口。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'net.listening.ports',
          category: CATEGORY.NETWORK,
          label: '监听端口',
          value: null,
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'netstat / ss',
          explanation: '监听端口没有读到——可能需要管理员权限。',
        }),
      );
    }

    const vpnPrefixes = ['tun', 'tap', 'utun', 'ppp', 'vpn', 'wg'];
    const vpnInterfaces = ifaceNames.filter((name) => {
      const lower = name.toLowerCase();
      return vpnPrefixes.some((p) => lower.startsWith(p));
    });
    const hasVpn = vpnInterfaces.length > 0;
    const vpnDisplay = hasVpn
      ? `可能使用 VPN（接口: ${vpnInterfaces.join(', ')}）`
      : '未检测到 VPN 接口';

    points.push(
      createDataPoint({
        id: 'net.vpn',
        category: CATEGORY.NETWORK,
        label: 'VPN 判断',
        value: hasVpn,
        displayValue: vpnDisplay,
        sensitivity: SENSITIVITY.MEDIUM,
        sourceApi: 'os.networkInterfaces() (tun/tap/utun)',
        explanation: '你是否在使用 VPN（通过检测虚拟网卡）——这个判断不一定百分百准确，但已经能给出线索。tun0、utun 这些虚拟网卡名称频繁出现，几乎可以肯定你在用 VPN。',
        riskNote: 'VPN 接口的名称本身可能暴露你用的 VPN 客户端类型。',
      }),
    );

    return points;
  },
};
