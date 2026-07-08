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
          explanation: '你的设备自报了它在局域网里的名字。同一网络里的其他设备都能看见它——并据此认出这台机器。',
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
          explanation: '你的处理器自报了型号——含厂商与频率，是设备指纹的常见部分。任何程序都能读到它，不需要任何权限。',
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
        explanation: '你的机器自报了逻辑处理器的数量——它反映了这台机器能并行承载的算力规模。',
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
        explanation: '你的设备自报了指令集架构（如 x64 / arm64）——它决定了能在这里运行的软件类型。',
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
          explanation: '你的处理器自报了标称频率（MHz）——越高，单核性能越强。',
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
        explanation: '你的机器自报了物理内存总量——它反映了这台机器同时承载多少任务的能力。',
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
        explanation: '你的设备自报了当前未被占用的内存——越低，意味着它正承受的负载越重。',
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
        explanation: '你的设备自报了内存占用比例——长期高于 85%，通常意味着该加内存或关掉一些程序了。',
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
            explanation: '你的设备自报了所有分区容量的总和——它反映了这台机器能存储的数据总规模。',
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
            explanation: '你的设备自报了已用与剩余的磁盘空间——剩余过少，它就跑不动了。',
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
            explanation: '你的设备自报了磁盘整体占用比例——超过 90%，读写性能会明显下降。',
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
        explanation: '你的设备自报了自上次开机至今的时长——长时间不重启，往往意味着它还没来得及装更新。',
      }),
    );

    try {
      const system = await si.system();
      const modelParts = [system.manufacturer, system.model].filter(Boolean);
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
          explanation: '你的设备自报了厂商与机型——设备指纹里的核心字段之一。',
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
      const system = await si.system();
      const rawSerial = system.serial && system.serial.trim();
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
          explanation: '你的设备自报了出厂序列号。它能唯一标识这台机器——全球范围内，没有第二台相同。',
          riskNote: hasSerial
            ? '序列号可被用于设备追踪与保修查询——它不该被随意分享，而没有任何一个网站会告诉你它被收走了。'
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
          explanation: '你的设备自报了出厂序列号。它能唯一标识这台机器——全球范围内，没有第二台相同。',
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
          explanation: '你的显卡自报了型号——含厂商与显存信息，常被用于驱动匹配与指纹识别。',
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
