(function () {
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;' :
      c === '<' ? '&lt;' :
      c === '>' ? '&gt;' :
      c === '"' ? '&quot;' :
      '&#39;'
    );
  }

  function inline(text) {
    return escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function isProgressLine(line) {
    return /[█░▓▒]/.test(line);
  }

  function render(md) {
    if (!md) return '';
    const lines = String(md).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;
    let listType = null;
    let para = [];

    function flushPara() {
      if (para.length) {
        out.push('<p>' + inline(para.join(' ')) + '</p>');
        para = [];
      }
    }
    function closeList() {
      if (listType) {
        out.push('</' + listType + '>');
        listType = null;
      }
    }

    while (i < lines.length) {
      const line = lines[i];
      if (line.trim() === '') {
        flushPara();
        closeList();
        i++;
        continue;
      }
      if (/^---+$/.test(line.trim())) {
        flushPara();
        closeList();
        out.push('<hr/>');
        i++;
        continue;
      }
      if (isProgressLine(line)) {
        flushPara();
        closeList();
        out.push('<pre class="md-progress">' + escapeHtml(line) + '</pre>');
        i++;
        continue;
      }
      const h = /^(#{1,3})\s+(.*)$/.exec(line);
      if (h) {
        flushPara();
        closeList();
        const level = h[1].length + 2;
        out.push('<h' + level + '>' + inline(h[2]) + '</h' + level + '>');
        i++;
        continue;
      }
      const ul = /^[-*]\s+(.*)$/.exec(line);
      if (ul) {
        flushPara();
        if (listType !== 'ul') {
          closeList();
          out.push('<ul>');
          listType = 'ul';
        }
        out.push('<li>' + inline(ul[1]) + '</li>');
        i++;
        continue;
      }
      const ol = /^\d+\.\s+(.*)$/.exec(line);
      if (ol) {
        flushPara();
        if (listType !== 'ol') {
          closeList();
          out.push('<ol>');
          listType = 'ol';
        }
        out.push('<li>' + inline(ol[1]) + '</li>');
        i++;
        continue;
      }
      para.push(line.trim());
      i++;
    }
    flushPara();
    closeList();
    return out.join('');
  }

  window.ExposedMarkdown = { render: render, escapeHtml: escapeHtml };
})();
