const os = require('os');
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const si = require('systeminformation');

const BYTES_TO_GB = 1024 * 1024 * 1024;

function bytesToGb(bytes) {
  return Math.round((bytes / BYTES_TO_GB) * 10) / 10;
}

/** @type {CollectorModule} */
module.exports = {
  id: 'hardware',
  category: CATEGORY.HARDWARE,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];

    try {
      const hostname = os.hostname();
      points.push(
        createDataPoint({
          id: 'hw.hostname',
          category: CATEGORY.HARDWARE,
          label: '主机名',
          value: hostname,
          displayValue: hostname,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'os.hostname()',
          explanation: '你的设备有自己的名字。它在你连接网络时主动广播了它。这个名字可能包含你的姓名、部门，或是你随手敲下的几个字母——无论如何，它都是识别你的线索之一。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'hw.hostname',
          category: CATEGORY.HARDWARE,
          label: '主机名',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'os.hostname()',
          explanation: '你的设备这次没有交出它的网络名字——读取未成功。',
        }),
      );
    }

    const cpus = os.cpus();
    const firstCpu = cpus[0];

    if (firstCpu) {
      points.push(
        createDataPoint({
          id: 'hw.cpu.model',
          category: CATEGORY.HARDWARE,
          label: 'CPU 型号',
          value: firstCpu.model,
          displayValue: firstCpu.model,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'os.cpus()[0].model',
          explanation: '你的 CPU 型号——知道这些，就能推断你的电脑是工作本、游戏本，还是服务器。八核十六线程的 i9 和双核赛扬，代表着完全不同的使用场景。',
        }),
      );
    }

    points.push(
      createDataPoint({
        id: 'hw.cpu.cores',
        category: CATEGORY.HARDWARE,
        label: 'CPU 逻辑核心数',
        value: cpus.length,
        displayValue: String(cpus.length),
        sensitivity: SENSITIVITY.LOW,
        sourceApi: 'os.cpus().length',
        explanation: '你的 CPU 核心数——和型号一起，组成了你设备的"大脑"画像。核心越多，并行能力越强。',
      }),
    );

    points.push(
      createDataPoint({
        id: 'hw.cpu.arch',
        category: CATEGORY.HARDWARE,
        label: 'CPU 架构',
        value: os.arch(),
        displayValue: os.arch(),
        sensitivity: SENSITIVITY.LOW,
        sourceApi: 'os.arch()',
        explanation: '你的 CPU 架构——x86_64 还是 arm64？后者暗示你可能在用苹果 M 系列芯片或树莓派。',
      }),
    );

    if (firstCpu && typeof firstCpu.speed === 'number') {
      points.push(
        createDataPoint({
          id: 'hw.cpu.speed',
          category: CATEGORY.HARDWARE,
          label: 'CPU 频率',
          value: firstCpu.speed,
          displayValue: `${firstCpu.speed} MHz`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'os.cpus()[0].speed',
          explanation: '你的 CPU 频率——标称频率越高，单核性能越强。它和型号、核心数一起，构成了你设备的算力画像。',
        }),
      );
    }

    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const totalMemGb = bytesToGb(totalMemBytes);
    const freeMemGb = bytesToGb(freeMemBytes);
    const usedMemGb = bytesToGb(totalMemBytes - freeMemBytes);
    const memUsagePct =
      totalMemBytes > 0
        ? Math.round(((totalMemBytes - freeMemBytes) / totalMemBytes) * 1000) / 10
        : 0;

    points.push(
      createDataPoint({
        id: 'hw.memory.total',
        category: CATEGORY.HARDWARE,
        label: '总内存',
        value: totalMemGb,
        displayValue: `${totalMemGb} GB`,
        sensitivity: SENSITIVITY.LOW,
        sourceApi: 'os.totalmem()',
        explanation: '你的总内存——暴露了你电脑的"胖瘦"，也暗示了你能否跑得动大型软件。32GB 的内存通常意味着你同时开着多个 IDE、虚拟机或浏览器几十个标签页；8GB 可能只是日常办公。',
      }),
    );

    points.push(
      createDataPoint({
        id: 'hw.memory.free',
        category: CATEGORY.HARDWARE,
        label: '可用内存',
        value: freeMemGb,
        displayValue: `${freeMemGb} GB`,
        sensitivity: SENSITIVITY.LOW,
        sourceApi: 'os.freemem()',
        explanation: '你的当前可用内存——越低，意味着它正承受的负载越重。结合总内存，能看出你是不是个"标签页不关"的人。',
      }),
    );

    points.push(
      createDataPoint({
        id: 'hw.memory.usage',
        category: CATEGORY.HARDWARE,
        label: '内存使用率',
        value: memUsagePct,
        displayValue: `${memUsagePct}%`,
        sensitivity: SENSITIVITY.LOW,
        sourceApi: '(os.totalmem()-os.freemem())/os.totalmem()',
        explanation: '你的内存使用率——长期高于 85%，通常意味着该加内存或关掉一些程序了。它和总内存、可用内存一起，画出了你电脑的"胖瘦"。',
      }),
    );

    try {
      const fsSizes = await si.fsSize();
      if (Array.isArray(fsSizes) && fsSizes.length > 0) {
        const totalSizeBytes = fsSizes.reduce((sum, d) => sum + (d.size || 0), 0);
        const totalUsedBytes = fsSizes.reduce((sum, d) => sum + (d.used || 0), 0);
        const totalAvailBytes = totalSizeBytes - totalUsedBytes;
        const totalSizeGb = bytesToGb(totalSizeBytes);
        const totalUsedGb = bytesToGb(totalUsedBytes);
        const totalAvailGb = bytesToGb(totalAvailBytes);
        const usagePct =
          totalSizeBytes > 0
            ? Math.round((totalUsedBytes / totalSizeBytes) * 1000) / 10
            : 0;

        points.push(
          createDataPoint({
            id: 'hw.disk.total',
            category: CATEGORY.HARDWARE,
            label: '硬盘总量',
            value: totalSizeGb,
            displayValue: `${totalSizeGb} GB`,
            sensitivity: SENSITIVITY.LOW,
            sourceApi: 'systeminformation.fsSize().size',
            explanation: '你的硬盘分区总容量——别人能猜到你存了多少电影、多少代码、多少"学习资料"。1TB 的硬盘用了 900GB，可能是重度下载用户。',
          }),
        );

        points.push(
          createDataPoint({
            id: 'hw.disk.used',
            category: CATEGORY.HARDWARE,
            label: '硬盘已用 / 剩余',
            value: { used: totalUsedGb, available: totalAvailGb },
            displayValue: `${totalUsedGb} GB 已用 / ${totalAvailGb} GB 剩余`,
            sensitivity: SENSITIVITY.LOW,
            sourceApi: 'systeminformation.fsSize().used',
            explanation: '你的硬盘已用与剩余空间——如果用了几百 GB 但几乎都是代码和文档，那更可能是开发者；如果塞满了视频和压缩包，那可能是另一种用户。',
          }),
        );

        points.push(
          createDataPoint({
            id: 'hw.disk.usage',
            category: CATEGORY.HARDWARE,
            label: '硬盘使用率',
            value: usagePct,
            displayValue: `${usagePct}%`,
            sensitivity: SENSITIVITY.LOW,
            sourceApi: 'systeminformation.fsSize().used/size',
            explanation: '你的硬盘使用率——超过 90%，读写性能会明显下降。它和已用空间一起，暴露了你的存储习惯。',
          }),
        );
      }
    } catch (e) {
      const diskLabels = ['硬盘总量', '硬盘已用 / 剩余', '硬盘使用率'];
      ['hw.disk.total', 'hw.disk.used', 'hw.disk.usage'].forEach((id, idx) => {
        points.push(
          createDataPoint({
            id,
            category: CATEGORY.HARDWARE,
            label: diskLabels[idx],
            value: null,
            displayValue: '未检测',
            sensitivity: SENSITIVITY.LOW,
            sourceApi: 'systeminformation.fsSize()',
            explanation: '这次没能读到磁盘分区信息——可能需要管理员权限。',
          }),
        );
      });
    }

    const uptimeSec = os.uptime();
    const uptimeHours = Math.floor(uptimeSec / 3600);
    const uptimeDays = Math.floor(uptimeHours / 24);
    const uptimeDisplay =
      uptimeDays > 0
        ? `${uptimeDays} 天 ${uptimeHours % 24} 小时`
        : `${uptimeHours} 小时 ${Math.floor((uptimeSec % 3600) / 60)} 分钟`;

    points.push(
      createDataPoint({
        id: 'hw.uptime',
        category: CATEGORY.HARDWARE,
        label: '系统运行时间',
        value: uptimeSec,
        displayValue: uptimeDisplay,
        sensitivity: SENSITIVITY.LOW,
        sourceApi: 'os.uptime()',
        explanation: '你的系统运行时间——长时间不重启，往往意味着它还没来得及装更新。也可能意味着你从不关机。',
      }),
    );

    let systemInfo = null;
    try {
      systemInfo = await si.system();
    } catch (e) {
      systemInfo = null;
    }

    try {
      if (!systemInfo) throw new Error('system info unavailable');
      const modelParts = [systemInfo.manufacturer, systemInfo.model].filter(Boolean);
      const modelStr = modelParts.join(' ').trim() || '未检测';

      points.push(
        createDataPoint({
          id: 'hw.system.model',
          category: CATEGORY.HARDWARE,
          label: '主板 / 设备型号',
          value: modelStr,
          displayValue: modelStr,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.system().model',
          explanation: '你的主板 / 设备型号——厂商与机型是设备指纹里的核心字段。它暴露了你的设备档次和购买渠道。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'hw.system.model',
          category: CATEGORY.HARDWARE,
          label: '主板 / 设备型号',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.system()',
          explanation: '这次没能读到设备型号——可能需要更高权限，或 DMI 信息不可用。',
        }),
      );
    }

    try {
      if (!systemInfo) throw new Error('system info unavailable');
      const rawSerial = systemInfo.serial && systemInfo.serial.trim();
      const hasSerial =
        rawSerial &&
        rawSerial !== '-' &&
        rawSerial.toLowerCase() !== 'to be filled by o.e.m.';

      points.push(
        createDataPoint({
          id: 'hw.system.serial',
          category: CATEGORY.HARDWARE,
          label: '设备序列号',
          value: hasSerial ? rawSerial : null,
          displayValue: hasSerial ? rawSerial : '未检测',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'systeminformation.system().serial',
          explanation: '你的设备序列号——序列号是这台机器唯一不变的身份证，比任何登录账号都持久。它让这台设备在全球数十亿设备中独一无二。',
          riskNote: hasSerial
            ? '序列号可被用于设备追踪与保修查询——它不该被随意分享，而没有任何一个网站会告诉你它收走了它。'
            : '这台机器这次没暴露序列号——可能因为权限，也可能厂商从未写入。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'hw.system.serial',
          category: CATEGORY.HARDWARE,
          label: '设备序列号',
          value: null,
          displayValue: '需要管理员权限查看',
          sensitivity: SENSITIVITY.HIGH,
          sourceApi: 'systeminformation.system().serial',
          explanation: '你的设备序列号——序列号是这台机器唯一不变的身份证，比任何登录账号都持久。它让这台设备在全球数十亿设备中独一无二。',
          riskNote: '这台机器这次没暴露序列号——可能因为权限，也可能厂商从未写入。',
        }),
      );
    }

    try {
      const graphics = await si.graphics();
      const controllers = graphics.controllers || [];
      const primaryGpu = controllers[0];
      const gpuModel = primaryGpu && primaryGpu.model ? primaryGpu.model : '未检测';

      points.push(
        createDataPoint({
          id: 'hw.gpu.model',
          category: CATEGORY.HARDWARE,
          label: 'GPU 型号',
          value: gpuModel,
          displayValue: gpuModel,
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.graphics().controllers[0].model',
          explanation: '你的显卡型号——是不是独显？能不能打 3A 大作？这些也一览无余。RTX 4090 暗示着你可能是个游戏玩家、3D 设计师或 AI 训练者；集显则更像办公机。',
        }),
      );
    } catch (e) {
      points.push(
        createDataPoint({
          id: 'hw.gpu.model',
          category: CATEGORY.HARDWARE,
          label: 'GPU 型号',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'systeminformation.graphics()',
          explanation: '这次没能读到显卡信息——可能因驱动或权限限制。',
        }),
      );
    }

    return points;
  },
};
