'use strict';

const { BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { generateExportReport } = require('./local-reporter');

const DIM_LABEL = {
  system: '系统指纹',
  network: '网络',
  software: '软件',
  file: '文件',
  behavior: '行为',
};

function timestampStr() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    '-' +
    pad(d.getHours()) +
    pad(d.getMinutes())
  );
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' :
    c === '"' ? '&quot;' : '&#39;'
  );
}

function buildScoreRing(score, color) {
  const size = 140;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const offset = c * (1 - pct);
  const cx = size / 2;
  const cy = size / 2;
  return (
    '<svg class="score-ring" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" stroke-width="' + stroke + '" fill="none" stroke="#2a2a2a"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" stroke-width="' + stroke + '" fill="none" ' +
        'stroke="' + escapeHtml(color) + '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '" ' +
        'transform="rotate(-90 ' + cx + ' ' + cy + ')" stroke-linecap="round"/>' +
      '<text x="' + cx + '" y="' + cy + '" text-anchor="middle" dominant-baseline="central" fill="' + escapeHtml(color) + '" font-size="42" font-family="Georgia, serif">' + score + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 24) + '" text-anchor="middle" dominant-baseline="central" fill="#a09a92" font-size="13">/100</text>' +
    '</svg>'
  );
}

function buildRadarSvg(radar, radarMax) {
  const dims = ['system', 'network', 'software', 'file', 'behavior'];
  const labels = DIM_LABEL;
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const r = 88;
  const rings = 4;

  function vertices(radius) {
    const pts = [];
    for (let i = 0; i < dims.length; i++) {
      const ang = -Math.PI / 2 + i * (2 * Math.PI / 5);
      pts.push({ x: cx + radius * Math.cos(ang), y: cy + radius * Math.sin(ang), ang: ang });
    }
    return pts;
  }
  function poly(pts) {
    return pts.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
  }

  let svg = '<svg class="radar" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">';
  for (let i = rings; i >= 1; i--) {
    const rr = r * i / rings;
    svg += '<polygon points="' + poly(vertices(rr)) + '" fill="none" stroke="#2a2a2a" stroke-width="1"/>';
  }
  const outer = vertices(r);
  for (const p of outer) {
    svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '" stroke="#2a2a2a" stroke-width="1"/>';
  }
  const dataPts = [];
  for (let i = 0; i < dims.length; i++) {
    const dim = dims[i];
    const v = Number(radar[dim]) || 0;
    const m = Number(radarMax[dim]) || 1;
    const ratio = Math.max(0, Math.min(1, v / m));
    const p = outer[i];
    dataPts.push({ x: cx + (p.x - cx) * ratio, y: cy + (p.y - cy) * ratio });
  }
  svg += '<polygon points="' + poly(dataPts) + '" fill="rgba(196,168,130,0.15)" stroke="#c4a882" stroke-width="2"/>';
  for (const p of dataPts) {
    svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3" fill="#c4a882"/>';
  }
  for (let i = 0; i < dims.length; i++) {
    const dim = dims[i];
    const p = outer[i];
    const lx = cx + (r + 16) * Math.cos(p.ang);
    const ly = cy + (r + 16) * Math.sin(p.ang);
    svg += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="middle" dominant-baseline="central" fill="#e8e4df" font-size="11">' + labels[dim] + '</text>';
    svg += '<text x="' + lx.toFixed(1) + '" y="' + (ly + 13).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" fill="#a09a92" font-size="10">' + (radar[dim] || 0) + '/' + (radarMax[dim] || 0) + '</text>';
  }
  svg += '</svg>';
  return svg;
}

function buildExportHtml(report, opts) {
  const redact = !!(opts && opts.redact);
  const score = Number(report.score) || 0;
  const color = report.color || '#c4a882';
  const levelLabel = report.level || '';

  const parts = [];
  parts.push('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">');
  parts.push('<style>');
  parts.push(`
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0a0a0a;
      color: #e8e4df;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
      font-size: 14px;
      line-height: 1.7;
      padding: 48px 56px;
      min-height: 100vh;
    }
    .header { text-align: center; margin-bottom: 40px; padding-bottom: 24px; border-bottom: 1px solid #2a2a2a; }
    .brand { font-family: Georgia, serif; font-size: 28px; color: #c4a882; letter-spacing: 6px; margin-bottom: 6px; }
    .tagline { color: #a09a92; font-size: 13px; letter-spacing: 3px; }
    .score-block { display: flex; align-items: center; justify-content: center; gap: 32px; margin: 36px 0; }
    .score-meta { text-align: left; }
    .score-label { color: #a09a92; font-size: 13px; letter-spacing: 2px; margin-bottom: 6px; }
    .score-level { font-size: 22px; font-family: Georgia, serif; }
    .section { margin: 32px 0; }
    .section-title {
      font-family: Georgia, serif;
      font-size: 16px;
      color: #c4a882;
      margin-bottom: 16px;
      padding-bottom: 8px;
      border-bottom: 1px solid #1e1e1e;
      letter-spacing: 1px;
    }
    .radar-wrap { text-align: center; margin: 16px 0; }
    .radar-data { color: #a09a92; font-size: 12px; text-align: center; margin-top: 8px; }
    .top-list { list-style: none; }
    .top-list li { padding: 10px 0; border-bottom: 1px solid #141414; }
    .top-rank { display: inline-block; color: #c4a882; font-weight: bold; margin-right: 10px; min-width: 28px; }
    .top-dim { color: #a09a92; font-size: 12px; margin-right: 8px; }
    .top-label { color: #e8e4df; }
    .top-detail { color: #6b6560; font-size: 13px; margin-top: 4px; margin-left: 38px; }
    .rules-list { list-style: none; }
    .rules-list li { padding: 6px 0; font-size: 13px; color: #a09a92; }
    .rule-id { color: #6b6560; font-family: 'Courier New', monospace; font-size: 12px; margin-right: 12px; }
    .rule-weight { color: #c4a882; float: right; }
    .suggestions { list-style: decimal; padding-left: 24px; }
    .suggestions li { padding: 8px 0; color: #e8e4df; }
    .footer {
      margin-top: 48px;
      padding-top: 24px;
      border-top: 1px solid #2a2a2a;
      text-align: center;
      color: #6b6560;
      font-size: 12px;
      line-height: 1.8;
    }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border: 1px solid #c4a882;
      color: #c4a882;
      font-size: 11px;
      letter-spacing: 1px;
      border-radius: 2px;
      margin-left: 10px;
    }
    @media print { body { padding: 24px; } }
  `);
  parts.push('</style></head><body>');

  parts.push('<div class="header">');
  parts.push('<div class="brand">EXPOSED</div>');
  parts.push('<div class="tagline">数字赤裸实录 · 隐私暴露报告</div>');
  parts.push('</div>');

  parts.push('<div class="score-block">');
  parts.push(buildScoreRing(score, color));
  parts.push('<div class="score-meta">');
  parts.push('<div class="score-label">总暴露评分</div>');
  parts.push('<div class="score-level" style="color:' + escapeHtml(color) + '">' + escapeHtml(levelLabel) + '</div>');
  if (redact) {
    parts.push('<div style="margin-top:8px;"><span class="badge">脱敏分享版</span></div>');
  }
  parts.push('</div>');
  parts.push('</div>');

  if (report.radar && report.radarMax) {
    parts.push('<div class="section">');
    parts.push('<div class="section-title">五维度雷达图</div>');
    parts.push('<div class="radar-wrap">');
    parts.push(buildRadarSvg(report.radar, report.radarMax));
    parts.push('</div>');
    parts.push('<div class="radar-data">系统指纹 ' + (report.radar.system || 0) + '/30 · 网络 ' + (report.radar.network || 0) + '/30 · 软件 ' + (report.radar.software || 0) + '/20 · 文件 ' + (report.radar.file || 0) + '/10 · 行为 ' + (report.radar.behavior || 0) + '/10</div>');
    parts.push('</div>');
  }

  if (Array.isArray(report.topRisks) && report.topRisks.length) {
    parts.push('<div class="section">');
    parts.push('<div class="section-title">最能锁定你身份的数据 Top 3</div>');
    parts.push('<ol class="top-list">');
    report.topRisks.forEach((r) => {
      parts.push(
        '<li>' +
          '<span class="top-rank">#' + escapeHtml(r.rank || '') + '</span>' +
          '<span class="top-dim">[' + escapeHtml(r.dimension || '') + ']</span>' +
          '<span class="top-label">' + escapeHtml(r.label || '') + '</span>' +
          (r.detail ? '<div class="top-detail">' + escapeHtml(r.detail) + '</div>' : '') +
        '</li>'
      );
    });
    parts.push('</ol>');
    parts.push('</div>');
  }

  if (Array.isArray(report.hitRules) && report.hitRules.length) {
    parts.push('<div class="section">');
    parts.push('<div class="section-title">命中规则明细</div>');
    parts.push('<ul class="rules-list">');
    report.hitRules.forEach((r) => {
      parts.push(
        '<li>' +
          '<span class="rule-id">' + escapeHtml(r.id || '') + '</span>' +
          escapeHtml(r.riskLabel || '') +
          '<span class="rule-weight">+' + escapeHtml(r.weight || 0) + '</span>' +
        '</li>'
      );
    });
    parts.push('</ul>');
    parts.push('</div>');
  }

  if (Array.isArray(report.suggestions) && report.suggestions.length) {
    parts.push('<div class="section">');
    parts.push('<div class="section-title">改善建议</div>');
    parts.push('<ol class="suggestions">');
    report.suggestions.forEach((s) => {
      parts.push('<li>' + escapeHtml(s) + '</li>');
    });
    parts.push('</ol>');
    parts.push('</div>');
  }

  parts.push('<div class="footer">');
  parts.push('<p>本报告由 Exposed 本地规则引擎生成——没联网，没上传，没出卖你。</p>');
  parts.push('<p>它只是把你电脑自己交出来的东西整理成了一份档案。关闭即消失。</p>');
  if (redact) {
    parts.push('<p style="margin-top:8px;color:#c4a882;">⚠ 脱敏分享版：IP / MAC / 序列号 / 用户目录等敏感字段已替换为 [已脱敏]。</p>');
  }
  parts.push('<p style="margin-top:8px;">生成时间：' + new Date().toLocaleString('zh-CN') + '</p>');
  parts.push('</div>');

  parts.push('</body></html>');
  return parts.join('');
}

async function showSaveDialog(format) {
  const filters = {
    md: [{ name: 'Markdown', extensions: ['md'] }],
    pdf: [{ name: 'PDF', extensions: ['pdf'] }],
    png: [{ name: 'PNG 图片', extensions: ['png'] }],
  };
  const defaultPath = 'exposed-report-' + timestampStr() + '.' + format;
  const result = await dialog.showSaveDialog({
    title: '导出报告',
    defaultPath: defaultPath,
    filters: filters[format] || filters.md,
  });
  return result.filePath || null;
}

async function exportMarkdown(collectResult, opts) {
  const report = generateExportReport(collectResult, opts);
  const filePath = await showSaveDialog('md');
  if (!filePath) return { ok: false, error: 'cancelled' };
  const header = report.redacted
    ? '> Exposed 隐私暴露报告 · 脱敏分享版\n> 生成时间：' + new Date().toLocaleString('zh-CN') + '\n\n'
    : '> Exposed 隐私暴露报告\n> 生成时间：' + new Date().toLocaleString('zh-CN') + '\n\n';
  fs.writeFileSync(filePath, header + report.markdown, 'utf8');
  shell.showItemInFolder(filePath);
  return { ok: true, path: filePath };
}

async function exportPdf(collectResult, opts) {
  const report = generateExportReport(collectResult, opts);
  const html = buildExportHtml(report, opts);
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 1100,
    webPreferences: { offscreen: false },
  });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const pdfData = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    const filePath = await showSaveDialog('pdf');
    if (!filePath) return { ok: false, error: 'cancelled' };
    fs.writeFileSync(filePath, pdfData);
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  } finally {
    win.destroy();
  }
}

async function exportPng(collectResult, opts) {
  const report = generateExportReport(collectResult, opts);
  const html = buildExportHtml(report, opts);
  const win = new BrowserWindow({
    show: false,
    width: 820,
    height: 1200,
    webPreferences: { offscreen: false },
  });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await new Promise((resolve) => setTimeout(resolve, 500));
    const image = await win.webContents.capturePage();
    const filePath = await showSaveDialog('png');
    if (!filePath) return { ok: false, error: 'cancelled' };
    fs.writeFileSync(filePath, image.toPNG());
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  } finally {
    win.destroy();
  }
}

async function exportReport(collectResult, opts) {
  const format = (opts && opts.format) || 'md';
  if (!collectResult) return { ok: false, error: 'no_collect_result' };
  try {
    if (format === 'md') return await exportMarkdown(collectResult, opts);
    if (format === 'pdf') return await exportPdf(collectResult, opts);
    if (format === 'png') return await exportPng(collectResult, opts);
    return { ok: false, error: 'unknown_format' };
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'export_failed' };
  }
}

module.exports = { exportReport, buildExportHtml, generateExportReport };
