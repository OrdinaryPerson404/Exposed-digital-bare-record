const { Worker } = require('worker_threads');
const path = require('path');
const { getAppStartTime } = require('./utils/app-start-time');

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

const COLLECT_TIMEOUT_MS = 30000;

async function runCollection({ platform, onModuleCollected }) {
  return new Promise((resolve) => {
    const worker = new Worker(path.join(__dirname, 'collector-worker.js'), {
      workerData: { platform, appStartTime: getAppStartTime() },
    });

    const partial = {
      schemaVersion: 1,
      collectedAt: Date.now(),
      platform,
      modules: {},
      errors: {},
    };

    let settled = false;
    let timeoutTimer = null;

    function cleanup() {
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
    }

    function settleOnce(value) {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    }

    timeoutTimer = setTimeout(() => {
      console.error('[collector-runner] overall timeout reached, terminating worker');
      worker.terminate().catch(() => {});
      settleOnce(partial);
    }, COLLECT_TIMEOUT_MS);

    worker.on('message', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'module') {
        partial.modules[msg.moduleId] = msg.dataPoints;
        if (onModuleCollected) onModuleCollected(msg.moduleId, msg.dataPoints);
      } else if (msg.type === 'done') {
        if (msg.result) {
          for (const k of Object.keys(msg.result.modules || {})) {
            partial.modules[k] = msg.result.modules[k];
          }
          partial.errors = msg.result.errors || partial.errors;
        }
        settleOnce(partial);
        worker.terminate().catch(() => {});
      } else if (msg.type === 'error') {
        console.error('[collector-runner] worker reported error:', msg.error);
        settleOnce(partial);
        worker.terminate().catch(() => {});
      }
    });

    worker.on('error', (e) => {
      console.error('[collector-runner] worker crashed, falling back to main:', e && e.message);
      fallbackToMain({ platform, onModuleCollected }).then(settleOnce).catch(() => settleOnce(partial));
    });

    worker.on('exit', (code) => {
      if (code !== 0 && !settled) {
        console.error('[collector-runner] worker exited with code', code);
        fallbackToMain({ platform, onModuleCollected }).then(settleOnce).catch(() => settleOnce(partial));
      }
    });
  });
}

async function fallbackToMain({ platform, onModuleCollected }) {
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
      if (onModuleCollected) onModuleCollected(mod.id, []);
      return;
    }
    try {
      const points = await mod.collect();
      const safe = Array.isArray(points) ? points : [];
      result.modules[mod.id] = safe;
      if (onModuleCollected) onModuleCollected(mod.id, safe);
    } catch (e) {
      const msg = (e && e.message) || String(e);
      console.error('[collector-runner] module', mod.id, 'failed:', msg);
      result.modules[mod.id] = [];
      result.errors[mod.id] = msg;
      if (onModuleCollected) onModuleCollected(mod.id, []);
    }
  });

  await Promise.allSettled(tasks);
  return result;
}

module.exports = { runCollection, collectors, COLLECT_TIMEOUT_MS };
