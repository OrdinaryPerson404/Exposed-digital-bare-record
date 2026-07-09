(function () {
  const TYPER_INTERVAL_MS = 15;
  const LOCAL_INTERVAL_MS = 20;
  const LOCAL_CHUNK = 3;
  const STREAM_CHUNK = 1;
  const STREAM_CATCHUP_CHUNK = 5;
  const STREAM_CATCHUP_THRESHOLD = 200;

  const RADAR_DIMS = ['system', 'network', 'software', 'file', 'behavior'];
  const RADAR_LABELS = {
    system: '系统指纹',
    network: '网络',
    software: '软件',
    file: '文件',
    behavior: '行为',
  };

  let container = null;
  let structuredEl = null;
  let markdownEl = null;
  let sourceTagEl = null;
  let backBtn = null;
  let continueBtn = null;

  let typewriterTimer = null;
  let typedBuffer = '';
  let typedCount = 0;
  let chunkSize = 1;
  let typerIntervalMs = TYPER_INTERVAL_MS;
  let streamMode = false;
  let onTypewriterDone = null;
  let aiBuffer = '';
  let lastMode = null;
  // 报告列表的空状态占位元素。一旦 reports-list 被重写 innerHTML 就会从 DOM 脱落，
  // 缓存住节点后可反复 re-append，避免空状态再也无法显示。
  let cachedEmptyEl = null;

  function ensureRefs() {
    container = document.getElementById('report-output');
    structuredEl = document.getElementById('report-structured');
    markdownEl = document.getElementById('report-markdown');
    sourceTagEl = document.getElementById('report-source-tag');
    backBtn = document.getElementById('report-back-btn');
    continueBtn = document.getElementById('report-continue-btn');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' :
      c === '"' ? '&quot;' : '&#39;'
    );
  }

  function clearTypewriter() {
    if (typewriterTimer) {
      clearInterval(typewriterTimer);
      typewriterTimer = null;
    }
  }

  function renderMarkdownPartial() {
    if (!markdownEl) return;
    const slice = typedBuffer.slice(0, typedCount);
    if (window.ExposedMarkdown) {
      markdownEl.innerHTML = window.ExposedMarkdown.render(slice);
    } else {
      markdownEl.textContent = slice;
    }
  }

  function renderMarkdownFull() {
    if (!markdownEl) return;
    if (window.ExposedMarkdown) {
      markdownEl.innerHTML = window.ExposedMarkdown.render(typedBuffer);
    } else {
      markdownEl.textContent = typedBuffer;
    }
  }

  function typewriterTick() {
    if (!markdownEl) return;
    if (typedCount >= typedBuffer.length) {
      if (streamMode) return;
      clearTypewriter();
      renderMarkdownFull();
      markdownEl.classList.remove('is-typing');
      const cb = onTypewriterDone;
      onTypewriterDone = null;
      if (cb) cb();
      return;
    }
    let chunk = chunkSize;
    if (streamMode && typedBuffer.length - typedCount > STREAM_CATCHUP_THRESHOLD) {
      chunk = STREAM_CATCHUP_CHUNK;
    }
    typedCount = Math.min(typedBuffer.length, typedCount + chunk);
    renderMarkdownPartial();
  }

  function startTypewriter(text, opts) {
    clearTypewriter();
    streamMode = false;
    const fast = !!(opts && opts.fast);
    chunkSize = fast ? LOCAL_CHUNK : STREAM_CHUNK;
    typerIntervalMs = fast ? LOCAL_INTERVAL_MS : TYPER_INTERVAL_MS;
    onTypewriterDone = (opts && opts.onDone) || null;
    typedBuffer = text || '';
    typedCount = 0;
    if (!markdownEl) return;
    markdownEl.innerHTML = '';
    if (!typedBuffer) {
      markdownEl.classList.remove('is-typing');
      if (onTypewriterDone) onTypewriterDone();
      return;
    }
    markdownEl.classList.add('is-typing');
    typewriterTimer = setInterval(typewriterTick, typerIntervalMs);
  }

  function reset() {
    ensureRefs();
    clearTypewriter();
    typedBuffer = '';
    typedCount = 0;
    aiBuffer = '';
    streamMode = false;
    onTypewriterDone = null;
    if (structuredEl) structuredEl.innerHTML = '';
    if (markdownEl) {
      markdownEl.innerHTML = '';
      markdownEl.classList.remove('is-typing');
    }
    if (sourceTagEl) sourceTagEl.textContent = '';
    if (backBtn) backBtn.hidden = true;
    if (continueBtn) continueBtn.hidden = true;
  }

  function showContainer() {
    ensureRefs();
    if (container) container.hidden = false;
    const grid = document.getElementById('report-mode-grid');
    if (grid) grid.hidden = true;
  }

  function hideContainer() {
    ensureRefs();
    if (container) container.hidden = true;
    const grid = document.getElementById('report-mode-grid');
    if (grid) grid.hidden = false;
  }

  function setSourceTag(text) {
    ensureRefs();
    if (sourceTagEl) sourceTagEl.textContent = text || '';
  }

  function showContinueButton() {
    ensureRefs();
    if (continueBtn) continueBtn.hidden = false;
  }

  function showBackButton() {
    ensureRefs();
    if (backBtn) backBtn.hidden = false;
  }

  function renderScoreRing(score, color) {
    const size = 168;
    const stroke = 10;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, score)) / 100;
    const offset = c * (1 - pct);
    const cx = size / 2;
    const cy = size / 2;
    return (
      '<svg class="score-ring" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">' +
        '<circle class="score-ring-bg" cx="' + cx + '" cy="' + cy + '" r="' + r + '" stroke-width="' + stroke + '" fill="none"/>' +
        '<circle class="score-ring-fg" cx="' + cx + '" cy="' + cy + '" r="' + r + '" stroke-width="' + stroke + '" fill="none" ' +
          'stroke="' + escapeHtml(color) + '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '" ' +
          'transform="rotate(-90 ' + cx + ' ' + cy + ')"/>' +
        '<text class="score-ring-num" x="' + cx + '" y="' + cy + '" text-anchor="middle" dominant-baseline="central" fill="' + escapeHtml(color) + '">' + score + '</text>' +
        '<text class="score-ring-unit" x="' + cx + '" y="' + (cy + 26) + '" text-anchor="middle" dominant-baseline="central">/100</text>' +
      '</svg>'
    );
  }

  function radarVertices(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < RADAR_DIMS.length; i++) {
      const ang = -Math.PI / 2 + i * (2 * Math.PI / 5);
      pts.push({
        x: cx + r * Math.cos(ang),
        y: cy + r * Math.sin(ang),
        ang: ang,
      });
    }
    return pts;
  }

  function polyStr(pts) {
    return pts.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
  }

  function renderRadar(radar, radarMax) {
    const size = 280;
    const cx = size / 2;
    const cy = size / 2;
    const r = 96;
    const rings = 4;
    let svg = '<svg class="radar-chart" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">';

    for (let i = rings; i >= 1; i--) {
      const rr = r * i / rings;
      const pts = radarVertices(cx, cy, rr);
      svg += '<polygon class="radar-grid" points="' + polyStr(pts) + '"/>';
    }

    const outer = radarVertices(cx, cy, r);
    for (const p of outer) {
      svg += '<line class="radar-axis" x1="' + cx + '" y1="' + cy + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '"/>';
    }

    const dataPts = [];
    for (let i = 0; i < RADAR_DIMS.length; i++) {
      const dim = RADAR_DIMS[i];
      const v = Number(radar[dim]) || 0;
      const m = Number(radarMax[dim]) || 1;
      const ratio = Math.max(0, Math.min(1, v / m));
      const p = outer[i];
      dataPts.push({
        x: cx + (p.x - cx) * ratio,
        y: cy + (p.y - cy) * ratio,
      });
    }
    svg += '<polygon class="radar-data" points="' + polyStr(dataPts) + '"/>';
    for (const p of dataPts) {
      svg += '<circle class="radar-dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="2.5"/>';
    }

    for (let i = 0; i < RADAR_DIMS.length; i++) {
      const dim = RADAR_DIMS[i];
      const p = outer[i];
      const lx = cx + (r + 18) * Math.cos(p.ang);
      const ly = cy + (r + 18) * Math.sin(p.ang);
      svg += '<text class="radar-label" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="middle" dominant-baseline="central">' + RADAR_LABELS[dim] + '</text>';
      svg += '<text class="radar-value" x="' + lx.toFixed(1) + '" y="' + (ly + 14).toFixed(1) + '" text-anchor="middle" dominant-baseline="central">' + (radar[dim] || 0) + '/' + (radarMax[dim] || 0) + '</text>';
    }
    svg += '</svg>';
    return svg;
  }

  function renderStructured(report) {
    if (!structuredEl) return;
    const parts = [];
    const score = Number(report.score) || 0;
    const color = report.color || '#c4a882';

    parts.push('<div class="report-score-block">');
    parts.push(renderScoreRing(score, color));
    parts.push('<div class="report-score-meta">');
    parts.push('<div class="report-score-label">总暴露评分</div>');
    parts.push('<div class="report-score-level" style="color:' + escapeHtml(color) + '">' + escapeHtml(report.level || '') + '</div>');
    parts.push('</div>');
    parts.push('</div>');

    if (report.radar && report.radarMax) {
      parts.push('<div class="report-block report-radar-block">');
      parts.push('<div class="report-block-title">五维度雷达图</div>');
      parts.push(renderRadar(report.radar, report.radarMax));
      parts.push('</div>');
    }

    if (Array.isArray(report.topRisks) && report.topRisks.length) {
      parts.push('<div class="report-block">');
      parts.push('<div class="report-block-title">最能锁定你身份的数据 Top 3</div>');
      parts.push('<ol class="report-top-list">');
      report.topRisks.forEach((r) => {
        parts.push(
          '<li>' +
            '<span class="top-rank">#' + escapeHtml(r.rank || '') + '</span>' +
            '<span class="top-dim">[' + escapeHtml(r.dimension || '') + ']</span> ' +
            '<span class="top-label">' + escapeHtml(r.label || '') + '</span>' +
            (r.detail ? '<div class="top-detail">' + escapeHtml(r.detail) + '</div>' : '') +
          '</li>'
        );
      });
      parts.push('</ol>');
      parts.push('</div>');
    }

    if (Array.isArray(report.hitRules) && report.hitRules.length) {
      parts.push('<div class="report-block">');
      parts.push('<div class="report-block-title">命中规则明细</div>');
      parts.push('<ul class="report-rules-list">');
      report.hitRules.forEach((r) => {
        parts.push(
          '<li>' +
            '<span class="rule-id">' + escapeHtml(r.id || '') + '</span>' +
            '<span class="rule-label">' + escapeHtml(r.riskLabel || '') + '</span>' +
            '<span class="rule-weight">+' + escapeHtml(r.weight || 0) + '</span>' +
          '</li>'
        );
      });
      parts.push('</ul>');
      parts.push('</div>');
    }

    if (Array.isArray(report.suggestions) && report.suggestions.length) {
      parts.push('<div class="report-block">');
      parts.push('<div class="report-block-title">改善建议</div>');
      parts.push('<ol class="report-suggestions">');
      report.suggestions.forEach((s) => {
        parts.push('<li>' + escapeHtml(s) + '</li>');
      });
      parts.push('</ol>');
      parts.push('</div>');
    }

    structuredEl.innerHTML = parts.join('');
  }

  function autoSaveReport(reportData) {
    if (!window.exposed || !window.exposed.reports || !window.exposed.reports.save) return;
    try {
      window.exposed.reports.save(reportData).catch(function () { /* silent fail */ });
    } catch (e) { /* silent fail */ }
  }

  function renderLocalReport(report, opts) {
    ensureRefs();
    if (!report) return;
    lastMode = 'local';
    reset();
    showContainer();
    setSourceTag('本地规则引擎 · 没有发起任何网络请求');
    renderStructured(report);
    const md = report.markdown || '';
    // 查看历史报告时不再次落盘，避免每次查看都复制一份。
    const suppressSave = !!(opts && opts.suppressSave);
    startTypewriter(md, {
      fast: true,
      onDone: function () {
        showContinueButton();
        if (!suppressSave) {
          autoSaveReport({
            source: 'local',
            markdown: report.markdown,
            score: report.score,
            radar: report.radar,
            radarMax: report.radarMax,
            topRisks: report.topRisks,
            hitRules: report.hitRules,
            suggestions: report.suggestions,
            level: report.level,
            color: report.color,
          });
        }
      },
    });
  }

  function startAiStream() {
    ensureRefs();
    lastMode = 'ai';
    reset();
    showContainer();
    setSourceTag('DeepSeek AI · 流式生成中…');
    aiBuffer = '';
    streamMode = true;
    chunkSize = STREAM_CHUNK;
    onTypewriterDone = null;
    typedBuffer = '';
    typedCount = 0;
    if (markdownEl) {
      markdownEl.innerHTML = '<p class="md-waiting">等 AI 写下第一个字…</p>';
      markdownEl.classList.add('is-typing');
    }
    clearTypewriter();
    typewriterTimer = setInterval(typewriterTick, TYPER_INTERVAL_MS);
  }

  function appendAiToken(token) {
    if (!token) return;
    aiBuffer += String(token);
    typedBuffer = aiBuffer;
  }

  function finishAiStream() {
    streamMode = false;
    clearTypewriter();
    if (markdownEl) {
      renderMarkdownFull();
      markdownEl.classList.remove('is-typing');
      const note = document.createElement('p');
      note.className = 'md-source-note';
      note.textContent = '这份报告由 DeepSeek AI 写下。';
      markdownEl.appendChild(note);
    }
    setSourceTag('DeepSeek AI · 写完了');
    showContinueButton();
    autoSaveReport({
      source: 'ai',
      markdown: aiBuffer,
      score: 0,
      radar: null,
      radarMax: null,
      topRisks: null,
      hitRules: null,
      suggestions: null,
      level: '',
      color: '#c4a882',
    });
  }

  function showAiError(err) {
    ensureRefs();
    clearTypewriter();
    streamMode = false;
    if (markdownEl) markdownEl.classList.remove('is-typing');
    setSourceTag((err && err.sourceTag) || '生成失败');
    if (structuredEl) structuredEl.innerHTML = '';
    if (markdownEl) {
      const msg = (err && err.message) || 'unknown_error';
      const suggestion = (err && err.suggestion) || '建议换一种报告模式试试';
      const title = (err && err.title) || '报告没能生成';
      markdownEl.innerHTML =
        '<div class="md-error">' +
          '<p class="md-error-title">' + escapeHtml(title) + '</p>' +
          '<p class="md-error-msg">' + escapeHtml(msg) + '</p>' +
          '<p class="md-error-suggestion">' + escapeHtml(suggestion) + '</p>' +
        '</div>';
    }
    if (continueBtn) continueBtn.hidden = true;
    showBackButton();
  }

  function getLastMode() {
    return lastMode;
  }

  function loadReportsList() {
    const listEl = document.getElementById('reports-list');
    if (!listEl) return;
    if (!window.exposed || !window.exposed.reports) return;

    if (!cachedEmptyEl) cachedEmptyEl = document.getElementById('reports-empty');
    const emptyEl = cachedEmptyEl;

    window.exposed.reports.list().then(function (reports) {
      if (!reports || reports.length === 0) {
        listEl.innerHTML = '';
        if (emptyEl) {
          emptyEl.style.display = '';
          listEl.appendChild(emptyEl);
        }
        return;
      }
      if (emptyEl) emptyEl.style.display = 'none';
      listEl.innerHTML = reports
        .map(function (r) {
          const date = new Date(r.createdAt).toLocaleString('zh-CN');
          const sourceLabel = r.source === 'ai' ? 'DeepSeek AI' : '本地规则引擎';
          const scoreColor =
            r.score >= 86 ? '#c84a4a' : r.score >= 61 ? '#d4844a' : r.score >= 31 ? '#c4a882' : '#6b8e5a';
          return (
            '<article class="report-card" data-report-id="' +
            escapeHtml(r.id) +
            '">' +
            '<div class="report-card-header">' +
            '<span class="report-card-source">' +
            escapeHtml(sourceLabel) +
            '</span>' +
            '<span class="report-card-date">' +
            escapeHtml(date) +
            '</span>' +
            '</div>' +
            '<div class="report-card-score" style="color:' +
            scoreColor +
            '">' +
            (r.score || 0) +
            '/100</div>' +
            '<div class="report-card-actions">' +
            '<button class="btn-ghost report-card-view" data-id="' +
            escapeHtml(r.id) +
            '">查看</button>' +
            '<button class="btn-ghost report-card-delete" data-id="' +
            escapeHtml(r.id) +
            '">删除</button>' +
            '</div>' +
            '</article>'
          );
        })
        .join('');

      // 保留空状态节点（隐藏）附在列表末尾，便于后续切换显示。
      if (emptyEl) listEl.appendChild(emptyEl);

      const viewBtns = listEl.querySelectorAll('.report-card-view');
      for (let i = 0; i < viewBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            viewReport(btn.getAttribute('data-id'));
          });
        })(viewBtns[i]);
      }
      const delBtns = listEl.querySelectorAll('.report-card-delete');
      for (let i = 0; i < delBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            deleteReport(btn.getAttribute('data-id'));
          });
        })(delBtns[i]);
      }
    }).catch(function () { /* ignore */ });
  }

  function viewReport(id) {
    if (!window.exposed || !window.exposed.reports) return;
    window.exposed.reports.load(id).then(function (report) {
      if (!report) return;
      // 跳到扫描页，用既有渲染基础设施展示这份历史报告。
      if (window.ExposedRouter) window.ExposedRouter.navigateTo('scan');
      if (report.source === 'local' && report.radar) {
        // 复用本地报告渲染管线；suppressSave 避免查看时再复制一份。
        window.ExposedReport.renderLocalReport(report, { suppressSave: true });
      } else {
        // AI 报告：仅有 markdown，直接打字机渲染。
        ensureRefs();
        reset();
        showContainer();
        setSourceTag('DeepSeek AI · 历史报告');
        if (structuredEl) structuredEl.innerHTML = '';
        startTypewriter(report.markdown || '', { fast: true, onDone: showContinueButton });
      }
    }).catch(function () { /* ignore */ });
  }

  function deleteReport(id) {
    if (!window.exposed || !window.exposed.reports) return;
    window.exposed.reports.delete(id).then(function () {
      loadReportsList(); // 刷新列表
    }).catch(function () { /* ignore */ });
  }

  window.ExposedReport = {
    renderLocalReport: renderLocalReport,
    startAiStream: startAiStream,
    appendAiToken: appendAiToken,
    finishAiStream: finishAiStream,
    showAiError: showAiError,
    reset: reset,
    showContainer: showContainer,
    hideContainer: hideContainer,
    showBackButton: showBackButton,
    getLastMode: getLastMode,
    loadReportsList: loadReportsList,
  };

  // 报告页激活时刷新列表。
  if (window.ExposedRouter) {
    window.ExposedRouter.onPageChange(function (pageId) {
      if (pageId === 'reports') loadReportsList();
    });
  }
})();
