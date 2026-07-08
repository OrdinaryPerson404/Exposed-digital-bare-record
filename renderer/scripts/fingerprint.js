(function () {
  const BAR_COUNT = 16;
  const ACCENT = '#c4a882';

  async function computeFingerprintBytes(dataPoints) {
    const sorted = (dataPoints || []).slice().sort((a, b) => {
      const ia = String((a && a.id) || '');
      const ib = String((b && b.id) || '');
      return ia < ib ? -1 : ia > ib ? 1 : 0;
    });
    const input = JSON.stringify(sorted);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return new Uint8Array(digest).slice(0, BAR_COUNT);
  }

  function bytesToSvg(bytes) {
    const vbW = 144;
    const vbH = 100;
    const barW = 6;
    const gap = 3;
    const bars = [];
    for (let i = 0; i < bytes.length; i++) {
      const h = 20 + (bytes[i] / 255) * 80;
      const x = i * (barW + gap);
      const y = vbH - h;
      bars.push(
        '<rect x="' + x + '" y="' + y.toFixed(2) + '" width="' + barW + '" height="' + h.toFixed(2) + '" fill="' + ACCENT + '" />'
      );
    }
    return (
      '<svg class="fingerprint-barcode" viewBox="0 0 ' + vbW + ' ' + vbH +
      '" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">' +
      bars.join('') + '</svg>'
    );
  }

  async function renderFingerprint(dataPoints) {
    const wrap = document.getElementById('fingerprint-wrap');
    if (!wrap) return;
    const bytes = await computeFingerprintBytes(dataPoints || []);
    wrap.innerHTML = bytesToSvg(bytes);
  }

  window.ExposedFingerprint = { renderFingerprint, computeFingerprintBytes, bytesToSvg };
})();
