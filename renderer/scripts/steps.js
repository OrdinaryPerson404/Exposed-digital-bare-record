(function () {
  const STEP_IDS = ['step-1', 'step-2', 'step-3', 'step-4', 'step-5', 'step-6'];

  const STATE_TO_STEP = {
    init: 'step-1',
    privacy_ack: 'step-1',
    scanning: 'step-2',
    collecting: 'step-3',
    revealing: 'step-3',
    ready: 'step-4',
    report_local: 'step-5',
    report_ai_generating: 'step-5',
    done: 'step-6',
  };

  const SCAN_DURATION = 3000;
  const REVEAL_INTERVAL = 2000;
  const REVEAL_MIN_MS = 300;

  let timers = [];
  let demoCollectDone = false;

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
  }

  function later(fn, ms) {
    const t = setTimeout(fn, ms);
    timers.push(t);
    return t;
  }

  function showStep(stepId) {
    if (!STEP_IDS.includes(stepId)) return;
    document.querySelectorAll('.step').forEach((el) => el.classList.remove('is-active'));
    const target = document.getElementById(stepId);
    if (target) target.classList.add('is-active');
    var scanPage = document.getElementById('page-scan');
    if (scanPage) scanPage.setAttribute('data-scan-step', stepId);
  }

  function showStepForState(state) {
    const stepId = STATE_TO_STEP[state];
    if (stepId) showStep(stepId);
  }

  function showFinale(mode) {
    showStep('step-6');
    const aiExtra = document.getElementById('finale-ai-extra');
    if (aiExtra) aiExtra.hidden = mode !== 'ai';
  }

  function getDemoData() {
    return (window.ExposedData && window.ExposedData.DEMO_DATA) || [];
  }

  function updateCounter(n, total) {
    const el = document.getElementById('reveal-counter');
    if (el) el.textContent = '已交出 ' + n + '/' + total + ' 项';
  }

  function updateRuler(n, total) {
    const fill = document.querySelector('.ruler-fill');
    if (!fill) return;
    const pct = total ? (n / total) * 100 : 0;
    fill.style.height = pct + '%';
  }

  function startScanDemo() {
    clearTimers();
    showStep('step-2');
    const scanDone = document.getElementById('scan-done');
    if (scanDone) scanDone.hidden = true;
    later(() => {
      if (scanDone) scanDone.hidden = false;
    }, SCAN_DURATION);
    const btn = document.getElementById('scan-continue-btn');
    if (btn) {
      const fresh = btn.cloneNode(true);
      btn.parentNode.replaceChild(fresh, btn);
      fresh.addEventListener('click', () => {
        if (scanDone) scanDone.hidden = true;
        beginRevealDemo();
      });
    }
  }

  function computeDemoInterval(queueLen) {
    if (demoCollectDone && queueLen > 0) {
      return Math.max(REVEAL_MIN_MS, REVEAL_INTERVAL - queueLen * 100);
    }
    return REVEAL_INTERVAL;
  }

  function beginRevealDemo() {
    showStep('step-3');
    const data = getDemoData();
    const stream = document.getElementById('cards-stream');
    if (stream) stream.innerHTML = '';
    updateCounter(0, data.length);
    updateRuler(0, data.length);
    if (window.ExposedData) {
      window.ExposedData.collectResult = { modules: { _demo: data } };
      window.ExposedData.allDataPoints = data.slice();
    }

    const revealDone = document.getElementById('reveal-done');
    const revealCount = document.getElementById('reveal-done-count');
    if (revealDone) revealDone.hidden = true;

    demoCollectDone = true;
    const queue = data.slice();
    let revealed = 0;

    function scheduleNext() {
      if (queue.length === 0) {
        later(() => {
          if (revealCount) revealCount.textContent = String(data.length);
          if (revealDone) revealDone.hidden = false;
          const btn = document.getElementById('reveal-continue-btn');
          if (btn) {
            const fresh = btn.cloneNode(true);
            btn.parentNode.replaceChild(fresh, btn);
            fresh.addEventListener('click', () => {
              if (revealDone) revealDone.hidden = true;
              showSummary(data);
            });
          }
        }, REVEAL_INTERVAL);
        return;
      }
      const interval = computeDemoInterval(queue.length);
      later(() => {
        const dp = queue.shift();
        if (window.ExposedData) window.ExposedData.addDataPointCard(dp);
        revealed++;
        updateCounter(revealed, data.length);
        updateRuler(revealed, data.length);
        scheduleNext();
      }, interval);
    }

    scheduleNext();
  }

  function showSummary(dataPoints) {
    showStep('step-4');
    const countEl = document.getElementById('summary-count');
    if (countEl) countEl.textContent = String((dataPoints || []).length);
    if (window.ExposedFingerprint) {
      window.ExposedFingerprint.renderFingerprint(dataPoints || []).catch(() => {});
    }
  }

  window.ExposedSteps = {
    showStep,
    showStepForState,
    showFinale,
    startScanDemo,
    beginRevealDemo,
    showSummary,
  };
})();
