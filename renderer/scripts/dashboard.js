(function () {
  // Dashboard / overview page.
  // 绑定最近扫描时间、数据点数量、已生成报告数。仅反映当前会话内发生的扫描
  // （主进程未暴露读取历史采集结果的 IPC）。

  /** 上次扫描完成的时间戳（毫秒），会话内有效。 */
  let lastScanAt = null;

  let els = null;

  function ensureRefs() {
    if (els) return els;
    els = {
      lastScanValue: document.getElementById('dash-last-scan-value'),
      dataPointsValue: document.getElementById('dash-data-points-value'),
      reportsValue: document.getElementById('dash-reports-value'),
      scanBtn: document.getElementById('dash-scan-btn'),
    };
    return els;
  }

  /**
   * 从采集结果中统计数据点总数。
   * result.modules 是 { moduleId: dataPoints[] } 形状（见 main/collector-runner.js），
   * 不是带 .dataPoints 字段的模块数组——这里按真实形状求和。
   * @param {{ modules?: Object<string, Array> }} result - 采集完成载荷
   * @returns {number} 数据点总数
   */
  function countDataPoints(result) {
    if (!result || !result.modules || typeof result.modules !== 'object') return 0;
    let total = 0;
    const modules = result.modules;
    for (const key of Object.keys(modules)) {
      const arr = modules[key];
      if (Array.isArray(arr)) total += arr.length;
    }
    return total;
  }

  /**
   * 把时间戳格式化为 HH:MM（24 小时制，中文区域）。
   * @param {number} ts - 毫秒时间戳
   * @returns {string} 形如 "14:09" 的字符串
   */
  function formatScanTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch (e) {
      return String(ts);
    }
  }

  function refreshReportsCount() {
    const refs = ensureRefs();
    if (!refs.reportsValue) return;
    if (!window.exposed || !window.exposed.reports || !window.exposed.reports.list) return;
    window.exposed.reports
      .list()
      .then(function (reports) {
        const count = Array.isArray(reports) ? reports.length : 0;
        refs.reportsValue.textContent = String(count);
      })
      .catch(function () {
        // 静默失败：保留现有数值（初始为 "0"）
      });
  }

  function handleCollectDone(result) {
    const refs = ensureRefs();
    lastScanAt = Date.now();
    const count = countDataPoints(result);
    if (refs.lastScanValue) {
      refs.lastScanValue.textContent = formatScanTime(lastScanAt);
    }
    if (refs.dataPointsValue) {
      refs.dataPointsValue.textContent = String(count);
    }
    // 报告数可能因为这次扫描而变化（用户随后生成报告），刷新一次。
    refreshReportsCount();
  }

  function wireScanButton() {
    const refs = ensureRefs();
    if (refs.scanBtn && window.ExposedRouter && typeof window.ExposedRouter.navigateTo === 'function') {
      refs.scanBtn.addEventListener('click', function () {
        window.ExposedRouter.navigateTo('scan');
      });
    }
  }

  function subscribeCollectDone() {
    if (!window.exposed || typeof window.exposed.onCollectDone !== 'function') return;
    // onCollectDone 返回取消订阅函数；本脚本随应用生命周期存在，无需手动取消。
    window.exposed.onCollectDone(function (result) {
      handleCollectDone(result);
    });
  }

  function subscribePageChange() {
    if (!window.ExposedRouter || typeof window.ExposedRouter.onPageChange !== 'function') return;
    window.ExposedRouter.onPageChange(function (pageId) {
      if (pageId === 'dashboard') refreshReportsCount();
    });
  }

  function init() {
    ensureRefs();
    wireScanButton();
    refreshReportsCount();
    subscribeCollectDone();
    subscribePageChange();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
