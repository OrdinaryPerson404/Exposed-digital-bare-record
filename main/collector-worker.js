const { parentPort, workerData } = require('worker_threads');

const collectors = [
  require('./collectors/hardware'),
  require('./collectors/os'),
  require('./collectors/network'),
  require('./collectors/software'),
  require('./collectors/filesystem'),
  require('./collectors/processes'),
  require('./collectors/env'),
  require('./collectors/devtools'),
  require('./collectors/behavior'),
  require('./collectors/advanced'),
];

async function run() {
  const { platform } = workerData;
  const result = {
    schemaVersion: 1,
    collectedAt: Date.now(),
    platform,
    modules: {},
    errors: {},
  };

  const tasks = collectors.map(async (mod) => {
    if (!Array.isArray(mod.platforms) || !mod.platforms.includes(platform)) {
      result.modules[mod.id] = [];
      parentPort.postMessage({ type: 'module', moduleId: mod.id, dataPoints: [] });
      return;
    }
    try {
      const points = await mod.collect();
      const safe = Array.isArray(points) ? points : [];
      result.modules[mod.id] = safe;
      parentPort.postMessage({ type: 'module', moduleId: mod.id, dataPoints: safe });
    } catch (e) {
      const msg = (e && e.message) || String(e);
      result.modules[mod.id] = [];
      result.errors[mod.id] = msg;
      parentPort.postMessage({ type: 'module', moduleId: mod.id, dataPoints: [] });
    }
  });

  await Promise.allSettled(tasks);
  parentPort.postMessage({ type: 'done', result });
}

run().catch((e) => {
  parentPort.postMessage({ type: 'error', error: (e && e.message) || String(e) });
});
