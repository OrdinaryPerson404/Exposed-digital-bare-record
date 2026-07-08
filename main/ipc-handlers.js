const { ipcMain } = require('electron');
const crypto = require('crypto');
const { IPC_CHANNELS, APP_STATE } = require('../shared/types');
const { runCollection } = require('./collector-runner');
const { generateReport } = require('./ai/local-reporter');
const { buildPrompt } = require('./ai/prompt-builder');
const { streamAnalyze } = require('./ai/deepseek-client');

const BEHAVIOR_POINT_IDS = {
  mouseMoves: 'behavior.mouseMoves',
  keyPresses: 'behavior.keyPresses',
  focusSwitches: 'behavior.focusSwitches',
  resizes: 'behavior.resizes',
};

let cachedResult = null;

function mergeBehaviorCounts(counts) {
  if (!cachedResult || !cachedResult.modules || !cachedResult.modules.behavior) return;
  const points = cachedResult.modules.behavior;
  for (const key of Object.keys(BEHAVIOR_POINT_IDS)) {
    if (typeof counts[key] !== 'number') continue;
    const targetId = BEHAVIOR_POINT_IDS[key];
    const dp = points.find((p) => p && p.id === targetId);
    if (!dp) continue;
    dp.value = counts[key];
    dp.displayValue = String(counts[key]);
  }
}

function registerIpcHandlers({ stateMachine, getMainWindow }) {
  function sendToRenderer(channel, ...args) {
    const win = getMainWindow && getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, ...args);
    }
  }

  ipcMain.handle(IPC_CHANNELS.COLLECT_START, async () => {
    if (stateMachine.canTransition(APP_STATE.COLLECTING)) {
      stateMachine.transition(APP_STATE.COLLECTING);
    }
    const result = await runCollection({
      platform: process.platform,
      onModuleCollected: (moduleId, points) => {
        sendToRenderer(IPC_CHANNELS.MODULE_COLLECTED, { moduleId, dataPoints: points });
      },
    });
    cachedResult = result;
    if (stateMachine.canTransition(APP_STATE.REVEALING)) {
      stateMachine.transition(APP_STATE.REVEALING);
    }
    sendToRenderer(IPC_CHANNELS.COLLECT_DONE, result);
    return result;
  });

  ipcMain.handle(IPC_CHANNELS.GENERATE_LOCAL_REPORT, async () => {
    if (!cachedResult) {
      return {
        mode: 'local',
        error: 'no_collect_result',
        markdown: '> 没找到采集结果——请先做一次采集。',
      };
    }
    const report = generateReport(cachedResult);
    return { mode: 'local', ...report };
  });

  ipcMain.handle(IPC_CHANNELS.GENERATE_AI_REPORT, async (event, consentState) => {
    if (!cachedResult) {
      return { ok: false, error: 'no_collect_result' };
    }

    const prompt = buildPrompt(cachedResult, consentState);
    const requestId = crypto.randomUUID();

    if (stateMachine.canTransition(APP_STATE.REPORT_AI_GENERATING)) {
      stateMachine.transition(APP_STATE.REPORT_AI_GENERATING);
    }

    const sender = event && event.sender;
    function send(channel, ...args) {
      const win = getMainWindow && getMainWindow();
      const target = sender && !sender.isDestroyed() ? sender : win && !win.isDestroyed() ? win.webContents : null;
      if (target) target.send(channel, ...args);
    }

    streamAnalyze({
      prompt,
      requestId,
      onToken(content) {
        send(IPC_CHANNELS.AI_TOKEN, content);
      },
      onDone() {
        send(IPC_CHANNELS.AI_DONE, { requestId });
        if (stateMachine.canTransition(APP_STATE.DONE)) {
          stateMachine.transition(APP_STATE.DONE);
        }
      },
      onError(error, extra) {
        const message = error && error.message ? error.message : 'unknown_error';
        send(IPC_CHANNELS.AI_ERROR, {
          requestId,
          message,
          suggestion: 'AI 分析不可用——建议换成本地速览报告',
          statusCode: extra && extra.statusCode,
        });
      },
    });

    return { ok: true, requestId, mode: 'ai' };
  });

  ipcMain.handle(IPC_CHANNELS.USER_ACTION, async (event, action) => {
    if (!action || !action.type) return { ok: false, state: stateMachine.current };
    if (action.type === 'privacy_ack') {
      return { ok: true, state: stateMachine.current };
    }
    if (action.type === 'start_scan' && stateMachine.canTransition(APP_STATE.SCANNING)) {
      stateMachine.transition(APP_STATE.SCANNING);
      return { ok: true, state: stateMachine.current };
    }
    if (action.type === 'reveal_done' && stateMachine.canTransition(APP_STATE.READY)) {
      stateMachine.transition(APP_STATE.READY);
      return { ok: true, state: stateMachine.current };
    }
    if (action.type === 'behavior_counts' && action.counts) {
      mergeBehaviorCounts(action.counts);
      return { ok: true, state: stateMachine.current };
    }
    return { ok: false, state: stateMachine.current };
  });
}

function getCachedResult() {
  return cachedResult;
}

function setCachedResult(result) {
  cachedResult = result;
}

module.exports = { registerIpcHandlers, getCachedResult, setCachedResult };
