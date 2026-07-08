(function () {
  const GROUP_DEFS = [
    { id: 'hardware', label: '系统硬件', categories: ['hardware', 'os'] },
    { id: 'network', label: '网络（含 IP/MAC/SSID）', categories: ['network'] },
    { id: 'software', label: '软件与进程', categories: ['software', 'processes'] },
    { id: 'filesystem', label: '文件系统', categories: ['filesystem'] },
    { id: 'behavior', label: '行为数据', categories: ['behavior'] },
  ];

  const FALLBACK_LABELS = {
    env: '环境变量',
    devtools: '开发工具',
    advanced: '高级',
  };

  const HIGH_SENSITIVITY_TAG = '（高敏感，默认不勾选）';
  const MAX_VALUE_LEN = 80;

  let consentState = {};
  let groupCollapsed = {};
  let bound = false;

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;' :
      c === '<' ? '&lt;' :
      c === '>' ? '&gt;' :
      c === '"' ? '&quot;' :
      '&#39;'
    );
  }

  function truncateValue(value) {
    if (value == null) return '';
    const s = String(value);
    return s.length > MAX_VALUE_LEN ? s.slice(0, MAX_VALUE_LEN - 1) + '…' : s;
  }

  function getAllDataPoints() {
    const cr = window.ExposedData && window.ExposedData.collectResult;
    if (!cr || !cr.modules) return [];
    const points = [];
    for (const id in cr.modules) {
      const arr = cr.modules[id];
      if (Array.isArray(arr)) points.push.apply(points, arr);
    }
    return points;
  }

  function buildGroups(points) {
    const usedCats = {};
    const grouped = [];
    for (const def of GROUP_DEFS) {
      const items = points.filter((p) => def.categories.indexOf(p.category) !== -1);
      if (items.length === 0) continue;
      grouped.push({ id: def.id, label: def.label, items: items });
      def.categories.forEach((c) => { usedCats[c] = true; });
    }
    const fallbackBuckets = {};
    const fallbackOrder = [];
    for (const p of points) {
      if (usedCats[p.category]) continue;
      if (!fallbackBuckets[p.category]) {
        fallbackBuckets[p.category] = [];
        fallbackOrder.push(p.category);
      }
      fallbackBuckets[p.category].push(p);
    }
    fallbackOrder.forEach((cat) => {
      grouped.push({
        id: cat,
        label: FALLBACK_LABELS[cat] || cat,
        items: fallbackBuckets[cat],
      });
    });
    return grouped;
  }

  function defaultChecked(point) {
    return point.sensitivity !== 'high';
  }

  function initConsentState(points) {
    consentState = {};
    for (const p of points) {
      consentState[p.id] = defaultChecked(p);
    }
  }

  function countChecked() {
    let n = 0;
    for (const k in consentState) if (consentState[k]) n++;
    return n;
  }

  function renderField(point) {
    const checked = consentState[point.id];
    const isHigh = point.sensitivity === 'high';
    const valueText = truncateValue(point.displayValue != null ? point.displayValue : point.value);
    const tag = isHigh ? '<span class="consent-high-tag">' + escapeHtml(HIGH_SENSITIVITY_TAG) + '</span>' : '';
    return (
      '<label class="consent-field" data-id="' + escapeHtml(point.id) + '">' +
        '<input type="checkbox" class="consent-field-check" data-id="' + escapeHtml(point.id) + '"' +
          (checked ? ' checked' : '') + ' />' +
        '<span class="consent-field-label">' +
          '<span class="label-key">' + escapeHtml(point.label || point.id) + ':</span> ' +
          '<span class="label-value">' + escapeHtml(valueText) + '</span>' +
          tag +
        '</span>' +
      '</label>'
    );
  }

  function renderGroup(group) {
    const items = group.items;
    let checkedCount = 0;
    for (const p of items) if (consentState[p.id]) checkedCount++;
    const collapsed = !!groupCollapsed[group.id];
    return (
      '<section class="consent-group" data-group="' + escapeHtml(group.id) + '">' +
        '<div class="consent-group-head">' +
          '<div class="consent-group-info" data-toggle="' + escapeHtml(group.id) + '">' +
            '<span class="consent-group-arrow">' + (collapsed ? '▶' : '▼') + '</span>' +
            '<span class="consent-group-title">' + escapeHtml(group.label) + '</span>' +
            '<span class="consent-group-count">' + checkedCount + '/' + items.length + ' 已勾选</span>' +
          '</div>' +
          '<div class="consent-group-actions">' +
            '<button type="button" class="consent-mini-btn" data-group-select="' + escapeHtml(group.id) + '" data-value="1">全选</button>' +
            '<button type="button" class="consent-mini-btn" data-group-select="' + escapeHtml(group.id) + '" data-value="0">全不选</button>' +
          '</div>' +
        '</div>' +
        '<div class="consent-group-body"' + (collapsed ? ' style="display:none"' : '') + '>' +
          items.map(renderField).join('') +
        '</div>' +
      '</section>'
    );
  }

  function renderAll() {
    const container = document.getElementById('consent-groups');
    if (!container) return;
    const points = getAllDataPoints();
    const groups = buildGroups(points);
    container.innerHTML = groups.map(renderGroup).join('');
    updateGenerateBtn();
  }

  function setGroupValue(groupId, value) {
    const points = getAllDataPoints();
    const def = GROUP_DEFS.filter((d) => d.id === groupId)[0];
    const cats = def ? def.categories : [groupId];
    for (const p of points) {
      if (cats.indexOf(p.category) !== -1) {
        consentState[p.id] = !!value;
      }
    }
  }

  function refreshGroupUI() {
    const points = getAllDataPoints();
    const groups = buildGroups(points);
    for (const g of groups) {
      const section = document.querySelector('.consent-group[data-group="' + g.id + '"]');
      if (!section) continue;
      const countEl = section.querySelector('.consent-group-count');
      let checked = 0;
      for (const p of g.items) {
        if (consentState[p.id]) checked++;
        const check = section.querySelector('.consent-field-check[data-id="' + p.id + '"]');
        if (check) check.checked = !!consentState[p.id];
      }
      if (countEl) countEl.textContent = checked + '/' + g.items.length + ' 已勾选';
    }
  }

  function updateGenerateBtn() {
    const btn = document.getElementById('consent-generate-btn');
    const ack = document.getElementById('consent-ack-check');
    if (!btn) return;
    const n = countChecked();
    btn.textContent = '生成报告（已勾选 ' + n + ' 项）';
    const ackOk = !!(ack && ack.checked);
    btn.disabled = !ackOk || n === 0;
  }

  function open() {
    const points = getAllDataPoints();
    if (points.length === 0) return false;
    initConsentState(points);
    groupCollapsed = {};
    const ack = document.getElementById('consent-ack-check');
    if (ack) ack.checked = false;
    renderAll();
    const modal = document.getElementById('consent-modal');
    if (modal) modal.classList.remove('is-hidden');
    return true;
  }

  function close() {
    const modal = document.getElementById('consent-modal');
    if (modal) modal.classList.add('is-hidden');
    consentState = {};
    groupCollapsed = {};
  }

  function isReady() {
    return getAllDataPoints().length > 0;
  }

  function getConsentState() {
    const copy = {};
    for (const k in consentState) copy[k] = !!consentState[k];
    return copy;
  }

  function onGroupsClick(e) {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const selectBtn = target.closest('[data-group-select]');
    if (selectBtn) {
      const gid = selectBtn.getAttribute('data-group-select');
      const val = selectBtn.getAttribute('data-value') === '1';
      setGroupValue(gid, val);
      refreshGroupUI();
      updateGenerateBtn();
      return;
    }
    const toggleEl = target.closest('[data-toggle]');
    if (toggleEl) {
      const gid = toggleEl.getAttribute('data-toggle');
      groupCollapsed[gid] = !groupCollapsed[gid];
      renderAll();
    }
  }

  function onGroupsChange(e) {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.classList.contains('consent-field-check')) {
      const id = target.getAttribute('data-id');
      if (!id) return;
      consentState[id] = !!target.checked;
      refreshGroupUI();
      updateGenerateBtn();
    }
  }

  function onAckChange() {
    updateGenerateBtn();
  }

  function onCancel() {
    close();
  }

  async function onGenerate() {
    const btn = document.getElementById('consent-generate-btn');
    if (!btn || btn.disabled) return;
    const state = getConsentState();
    const modal = document.getElementById('consent-modal');
    if (modal) modal.classList.add('is-hidden');
    if (window.ExposedReport && typeof window.ExposedReport.startAiStream === 'function') {
      window.ExposedReport.startAiStream();
    }
    if (window.exposed && typeof window.exposed.generateAiReport === 'function') {
      try {
        const res = await window.exposed.generateAiReport(state);
        if (!res || !res.ok) {
          if (window.ExposedReport) {
            window.ExposedReport.showAiError({
              message: (res && res.error) || 'invoke_failed',
              suggestion: 'AI 分析不可用——建议换成本地速览报告',
            });
          }
        }
      } catch (e) {
        if (window.ExposedReport) {
          window.ExposedReport.showAiError({
            message: String((e && e.message) || e),
            suggestion: 'AI 分析不可用——建议换成本地速览报告',
          });
        }
      }
    }
  }

  function bindEvents() {
    if (bound) return;
    bound = true;
    const container = document.getElementById('consent-groups');
    if (container) {
      container.addEventListener('click', onGroupsClick);
      container.addEventListener('change', onGroupsChange);
    }
    const ack = document.getElementById('consent-ack-check');
    if (ack) ack.addEventListener('change', onAckChange);
    const cancelBtn = document.getElementById('consent-cancel-btn');
    if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
    const genBtn = document.getElementById('consent-generate-btn');
    if (genBtn) genBtn.addEventListener('click', onGenerate);
  }

  bindEvents();

  window.ExposedConsent = {
    open: open,
    close: close,
    isReady: isReady,
    getConsentState: getConsentState,
  };
})();
