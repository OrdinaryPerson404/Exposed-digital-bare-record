(function () {
  const modal = document.getElementById('privacy-modal');
  const ackBtn = document.getElementById('privacy-ack-btn');
  const startBtn = document.getElementById('start-btn');
  const toReportBtn = document.getElementById('to-report-btn');
  const reportLocalBtn = document.getElementById('report-local-btn');
  const reportAiBtn = document.getElementById('report-ai-btn');
  const reportNotReady = document.getElementById('report-not-ready');
  const reportBackBtn = document.getElementById('report-back-btn');
  const reportContinueBtn = document.getElementById('report-continue-btn');
  const restartBtn = document.getElementById('restart-btn');

  const scanStage = document.getElementById('scan-stage');
  const scanText = document.getElementById('scan-text');
  const scanDoneEl = document.getElementById('scan-done');
  const scanContinueBtn = document.getElementById('scan-continue-btn');
  const revealDoneEl = document.getElementById('reveal-done');
  const revealContinueBtn = document.getElementById('reveal-continue-btn');
  const revealDoneCountEl = document.getElementById('reveal-done-count');

  const CARD_INTERVAL_MS = 2000;
  const SCAN_DURATION_MS = 3000;
  const BEHAVIOR_REPORT_INTERVAL_MS = 5000;
  const MOUSE_THROTTLE_MS = 100;
  const REVEAL_MIN_MS = 300;

  const cardQueue = [];
  let cardTimer = null;
  let collectDone = false;
  let revealedCount = 0;
  let totalCount = 0;

  const behaviorCounts = { mouseMoves: 0, keyPresses: 0, focusSwitches: 0, resizes: 0 };
  let lastMouseAt = 0;
  let lastVisibilityHidden = false;
  let behaviorTimer = null;
  let scanCompleteNotified = false;
  let revealCompleteNotified = false;
  let scanCollectStarted = false;

  function hidePrivacyModal() {
    modal.classList.add('is-hidden');
  }

  function setScanAnimating(animating) {
    if (scanText) scanText.classList.toggle('is-stopped', !animating);
    const svg = document.querySelector('.fingerprint-svg');
    if (svg) {
      svg.querySelectorAll('path').forEach((p) => {
        p.style.animationPlayState = animating ? '' : 'paused';
      });
    }
    const scanLine = document.querySelector('.scan-line');
    if (scanLine) {
      scanLine.style.animationPlayState = animating ? '' : 'paused';
      if (!animating) scanLine.style.opacity = '0.35';
      else scanLine.style.opacity = '';
    }
  }

  function showScanDone() {
    if (scanCompleteNotified) return;
    scanCompleteNotified = true;
    setScanAnimating(false);
    if (scanDoneEl) scanDoneEl.hidden = false;
  }

  function hideScanDone() {
    if (scanDoneEl) scanDoneEl.hidden = true;
  }

  function showRevealDone() {
    if (revealCompleteNotified) return;
    if (!collectDone) return;
    if (cardQueue.length > 0) return;
    revealCompleteNotified = true;
    if (revealDoneCountEl) revealDoneCountEl.textContent = String(revealedCount);
    if (revealDoneEl) revealDoneEl.hidden = false;
  }

  function hideRevealDone() {
    if (revealDoneEl) revealDoneEl.hidden = true;
  }

  function onScanContinue() {
    hideScanDone();
    if (!scanCollectStarted) {
      scanCollectStarted = true;
      window.exposed.startCollect().catch(() => {});
    }
    if (window.ExposedSteps && window.ExposedSteps.showStep) {
      window.ExposedSteps.showStep('step-3');
    }
  }

  function onRevealContinue() {
    hideRevealDone();
    showSummary();
  }

  async function onPrivacyAck() {
    hidePrivacyModal();
    try {
      await window.exposed.sendUserAction({ type: 'privacy_ack' });
    } catch (e) {
      // 通道异常不阻塞演示流程
    }
  }

  async function onStart() {
    try {
      await window.exposed.sendUserAction({ type: 'start_scan' });
    } catch (e) {
      // 主进程未响应时由本地 demo 接管
    }
    scanCompleteNotified = false;
    scanCollectStarted = false;
    hideScanDone();
    setScanAnimating(true);
    if (window.ExposedSteps && window.ExposedSteps.showStep) {
      window.ExposedSteps.showStep('step-2');
    }
    setTimeout(() => {
      if (!scanCollectStarted) {
        scanCollectStarted = true;
        window.exposed.startCollect().catch(() => {});
      }
      showScanDone();
    }, SCAN_DURATION_MS);
  }

  function updateRevealCounter() {
    const el = document.getElementById('reveal-counter');
    if (el) el.textContent = '已交出 ' + revealedCount + '/' + totalCount + ' 项';
    const fill = document.querySelector('.ruler-fill');
    if (fill) {
      const pct = totalCount ? (revealedCount / totalCount) * 100 : 0;
      fill.style.height = pct + '%';
    }
  }

  function updateStep5Readiness() {
    const ready = !!(window.ExposedData && window.ExposedData.collectResult);
    if (reportLocalBtn) reportLocalBtn.disabled = !ready;
    if (reportAiBtn) reportAiBtn.disabled = !ready;
    if (reportNotReady) reportNotReady.hidden = ready;
  }

  function onToReport() {
    if (window.ExposedSteps && window.ExposedSteps.showStep) {
      window.ExposedSteps.showStep('step-5');
    }
    updateStep5Readiness();
  }

  async function onReportLocal() {
    if (reportLocalBtn && reportLocalBtn.disabled) return;
    if (!window.ExposedData || !window.ExposedData.collectResult) {
      updateStep5Readiness();
      return;
    }
    if (reportLocalBtn) reportLocalBtn.disabled = true;
    try {
      const report = await window.exposed.generateLocalReport();
      if (!report || report.error) {
        if (window.ExposedReport) {
          window.ExposedReport.showAiError({
            message: (report && report.error) || 'no_report',
            suggestion: '采集结果为空，请返回重新采集',
          });
          window.ExposedReport.showContainer();
          window.ExposedReport.showBackButton();
        }
        if (reportLocalBtn) reportLocalBtn.disabled = false;
        return;
      }
      if (window.ExposedReport && typeof window.ExposedReport.renderLocalReport === 'function') {
        window.ExposedReport.renderLocalReport(report);
      }
    } catch (e) {
      if (window.ExposedReport) {
        window.ExposedReport.showAiError({
          message: String((e && e.message) || e),
          suggestion: '本地规则引擎出错了——请重试',
        });
        window.ExposedReport.showContainer();
        window.ExposedReport.showBackButton();
      }
      if (reportLocalBtn) reportLocalBtn.disabled = false;
    }
  }

  function onReportAi() {
    if (reportAiBtn && reportAiBtn.disabled) return;
    if (!window.ExposedData || !window.ExposedData.collectResult) {
      updateStep5Readiness();
      return;
    }
    if (window.ExposedConsent && typeof window.ExposedConsent.open === 'function') {
      const ok = window.ExposedConsent.open();
      if (!ok) updateStep5Readiness();
    }
  }

  function onReportBack() {
    if (window.ExposedReport) {
      window.ExposedReport.reset();
      window.ExposedReport.hideContainer();
    }
    if (reportLocalBtn) reportLocalBtn.disabled = false;
    if (reportAiBtn) reportAiBtn.disabled = false;
    updateStep5Readiness();
  }

  function onReportContinue() {
    const mode = window.ExposedReport ? window.ExposedReport.getLastMode() : null;
    if (window.ExposedSteps && typeof window.ExposedSteps.showFinale === 'function') {
      window.ExposedSteps.showFinale(mode);
    } else if (window.ExposedSteps && window.ExposedSteps.showStep) {
      window.ExposedSteps.showStep('step-6');
    }
  }

  function onRestart() {
    if (window.ExposedReport) {
      window.ExposedReport.reset();
      window.ExposedReport.hideContainer();
    }
    if (window.ExposedData) {
      window.ExposedData.collectResult = null;
      window.ExposedData.allDataPoints = [];
    }
    cardQueue.length = 0;
    if (cardTimer) {
      clearTimeout(cardTimer);
      cardTimer = null;
    }
    if (behaviorTimer) {
      clearInterval(behaviorTimer);
      behaviorTimer = null;
    }
    collectDone = false;
    revealedCount = 0;
    totalCount = 0;
    scanCompleteNotified = false;
    revealCompleteNotified = false;
    scanCollectStarted = false;
    hideScanDone();
    hideRevealDone();
    setScanAnimating(true);
    updateRevealCounter();
    if (reportLocalBtn) reportLocalBtn.disabled = true;
    if (reportAiBtn) reportAiBtn.disabled = true;
    if (reportNotReady) reportNotReady.hidden = true;
    const countEl = document.getElementById('summary-count');
    if (countEl) countEl.textContent = '0';
    const fp = document.getElementById('fingerprint-wrap');
    if (fp) fp.innerHTML = '';
    const stream = document.getElementById('cards-stream');
    if (stream) stream.innerHTML = '';
    behaviorCounts.mouseMoves = 0;
    behaviorCounts.keyPresses = 0;
    behaviorCounts.focusSwitches = 0;
    behaviorCounts.resizes = 0;
    startBehaviorTracking();
    if (window.ExposedSteps && window.ExposedSteps.showStep) {
      window.ExposedSteps.showStep('step-1');
    }
  }

  function computeRevealInterval() {
    const n = cardQueue.length;
    if (collectDone && n > 0) {
      return Math.max(REVEAL_MIN_MS, CARD_INTERVAL_MS - n * 100);
    }
    return CARD_INTERVAL_MS;
  }

  function scheduleNextCard() {
    if (cardTimer) return;
    if (cardQueue.length === 0) {
      maybeFinishReveal();
      return;
    }
    cardTimer = setTimeout(() => {
      cardTimer = null;
      const dp = cardQueue.shift();
      if (window.ExposedData) window.ExposedData.addDataPointCard(dp);
      revealedCount++;
      updateRevealCounter();
      scheduleNextCard();
    }, computeRevealInterval());
  }

  function enqueueCards(points) {
    if (!Array.isArray(points)) return;
    for (const dp of points) cardQueue.push(dp);
    totalCount += points.length;
    updateRevealCounter();
    scheduleNextCard();
  }

  function getAllDataPoints() {
    if (window.ExposedData && Array.isArray(window.ExposedData.allDataPoints)) {
      return window.ExposedData.allDataPoints;
    }
    return [];
  }

  function showSummary() {
    if (window.ExposedSteps && window.ExposedSteps.showStep) {
      window.ExposedSteps.showStep('step-4');
    }
    const allPoints = getAllDataPoints();
    const countEl = document.getElementById('summary-count');
    if (countEl) countEl.textContent = String(allPoints.length);
    if (window.ExposedFingerprint) {
      window.ExposedFingerprint.renderFingerprint(allPoints).catch(() => {});
    }
  }

  function maybeFinishReveal() {
    if (!collectDone) return;
    if (cardQueue.length > 0) return;
    reportBehavior();
    if (behaviorTimer) {
      clearInterval(behaviorTimer);
      behaviorTimer = null;
    }
    showRevealDone();
    try {
      window.exposed.sendUserAction({ type: 'reveal_done' }).catch(() => {});
    } catch (e) {
      // 状态迁移失败不阻塞展示
    }
  }

  function startBehaviorTracking() {
    document.addEventListener('mousemove', () => {
      const now = Date.now();
      if (now - lastMouseAt < MOUSE_THROTTLE_MS) return;
      lastMouseAt = now;
      behaviorCounts.mouseMoves++;
    });
    document.addEventListener('keydown', () => {
      behaviorCounts.keyPresses++;
    });
    document.addEventListener('visibilitychange', () => {
      const hidden = document.hidden;
      if (hidden !== lastVisibilityHidden) {
        lastVisibilityHidden = hidden;
        behaviorCounts.focusSwitches++;
      }
    });
    window.addEventListener('resize', () => {
      behaviorCounts.resizes++;
    });
    behaviorTimer = setInterval(reportBehavior, BEHAVIOR_REPORT_INTERVAL_MS);
  }

  function reportBehavior() {
    try {
      window.exposed.sendUserAction({
        type: 'behavior_counts',
        counts: {
          mouseMoves: behaviorCounts.mouseMoves,
          keyPresses: behaviorCounts.keyPresses,
          focusSwitches: behaviorCounts.focusSwitches,
          resizes: behaviorCounts.resizes,
        },
      });
    } catch (e) {
      // 上报失败忽略，下次定时器再试
    }
  }

  if (ackBtn) ackBtn.addEventListener('click', onPrivacyAck);
  if (startBtn) startBtn.addEventListener('click', onStart);
  if (toReportBtn) toReportBtn.addEventListener('click', onToReport);
  if (reportLocalBtn) reportLocalBtn.addEventListener('click', onReportLocal);
  if (reportAiBtn) reportAiBtn.addEventListener('click', onReportAi);
  if (reportBackBtn) reportBackBtn.addEventListener('click', onReportBack);
  if (reportContinueBtn) reportContinueBtn.addEventListener('click', onReportContinue);
  if (restartBtn) restartBtn.addEventListener('click', onRestart);
  if (scanContinueBtn) scanContinueBtn.addEventListener('click', onScanContinue);
  if (revealContinueBtn) revealContinueBtn.addEventListener('click', onRevealContinue);

  window.exposed.onStateChange(({ to }) => {
    if (!window.ExposedSteps) return;
    var scanPage = document.getElementById('page-scan');
    var currentScanStep = scanPage ? scanPage.getAttribute('data-scan-step') : null;
    if (to === 'collecting' && currentScanStep === 'step-2') {
      showScanDone();
      return;
    }
    if (to === 'ready' && currentScanStep === 'step-3') {
      showRevealDone();
      return;
    }
    window.ExposedSteps.showStepForState(to);
  });

  window.exposed.onModuleCollected((payload) => {
    if (!payload) return;
    const points = payload.dataPoints || payload.points || [];
    enqueueCards(points);
  });

  window.exposed.onCollectDone((result) => {
    if (window.ExposedData) {
      window.ExposedData.collectResult = result;
      const allPoints = [];
      if (result && result.modules) {
        for (const id in result.modules) {
          const arr = result.modules[id];
          if (Array.isArray(arr)) allPoints.push(...arr);
        }
      }
      window.ExposedData.allDataPoints = allPoints;
    }
    collectDone = true;
    updateStep5Readiness();
    maybeFinishReveal();
  });

  window.exposed.onBehaviorUpdate((updates) => {
    if (!updates || typeof updates !== 'object') return;
    if (window.ExposedData && Array.isArray(window.ExposedData.allDataPoints)) {
      for (const dp of window.ExposedData.allDataPoints) {
        const u = updates[dp.id];
        if (u) {
          dp.value = u.value;
          dp.displayValue = u.displayValue;
        }
      }
    }
    if (window.ExposedData && window.ExposedData.collectResult && window.ExposedData.collectResult.modules) {
      const behaviorPoints = window.ExposedData.collectResult.modules.behavior;
      if (Array.isArray(behaviorPoints)) {
        for (const dp of behaviorPoints) {
          const u = updates[dp.id];
          if (u) {
            dp.value = u.value;
            dp.displayValue = u.displayValue;
          }
        }
      }
    }
    for (const id of Object.keys(updates)) {
      const card = document.querySelector('article.data-card[data-id="' + id + '"]');
      if (card) {
        const valueEl = card.querySelector('.data-card-value');
        if (valueEl) valueEl.textContent = updates[id].displayValue;
      }
    }
  });

  window.exposed.onAiToken((payload) => {
    if (window.ExposedReport && typeof window.ExposedReport.appendAiToken === 'function') {
      const token = typeof payload === 'string' ? payload : (payload && payload.token) || (payload && payload.content) || '';
      window.ExposedReport.appendAiToken(token);
    }
  });

  window.exposed.onAiDone(() => {
    if (window.ExposedReport && typeof window.ExposedReport.finishAiStream === 'function') {
      window.ExposedReport.finishAiStream();
    }
  });

  window.exposed.onAiError((err) => {
    if (window.ExposedReport && typeof window.ExposedReport.showAiError === 'function') {
      window.ExposedReport.showAiError(Object.assign({ title: 'AI 分析不可用', sourceTag: 'AI 生成失败' }, err));
    }
  });

  startBehaviorTracking();
})();
