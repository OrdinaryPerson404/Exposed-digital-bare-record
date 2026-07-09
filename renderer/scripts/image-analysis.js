(function () {
  'use strict';

  // ===== 图片分析页 =====
  // 拖放 / 选择文件 → 预览 → 调用主进程视觉分析 → 流式渲染 Markdown 结果。
  // IPC 契约见 preload.js 的 window.exposed.image。

  var ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  var ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];

  var els = {};
  var state = {
    imageBase64: '', // 不含 data: 前缀的纯 base64
    dataUrl: '', // 含 data: 前缀，用于 <img src>
    mimeType: '',
    fileName: '',
    analyzing: false,
    currentRequestId: null,
    tokenBuffer: '',
    renderScheduled: false,
    unsubToken: null,
    unsubDone: null,
    unsubError: null,
  };

  function cacheElements() {
    els.dropZone = document.getElementById('image-drop-zone');
    els.fileInput = document.getElementById('image-file-input');
    els.dropText = document.getElementById('image-drop-text');
    els.dropHint = document.getElementById('image-drop-hint');
    els.previewWrap = document.getElementById('image-preview-wrap');
    els.preview = document.getElementById('image-preview');
    els.clearBtn = document.getElementById('image-clear-btn');
    els.actions = document.getElementById('image-actions');
    els.analyzeBtn = document.getElementById('image-analyze-btn');
    els.result = document.getElementById('image-result');
    els.resultTag = document.getElementById('image-result-tag');
    els.cardsStream = document.getElementById('image-cards-stream');
    els.resultChat = document.getElementById('image-result-chat');
    els.chatBtn = document.getElementById('image-chat-btn');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&'
        ? '&amp;'
        : c === '<'
          ? '&lt;'
          : c === '>'
            ? '&gt;'
            : c === '"'
              ? '&quot;'
              : '&#39;';
    });
  }

  function isAcceptedType(file) {
    if (!file) return false;
    if (file.type && ACCEPTED_TYPES.indexOf(file.type) !== -1) return true;
    // 兜底：某些系统不填 type，按扩展名判断。
    var name = (file.name || '').toLowerCase();
    for (var i = 0; i < ACCEPTED_EXTENSIONS.length; i++) {
      if (name.endsWith(ACCEPTED_EXTENSIONS[i])) return true;
    }
    return false;
  }

  function showDropError(message) {
    if (els.dropText) {
      els.dropText.textContent = message;
      els.dropText.style.color = 'var(--danger, #c84a4a)';
    }
    setTimeout(resetDropText, 2400);
  }

  function resetDropText() {
    if (!els.dropText) return;
    els.dropText.textContent = '拖放图片到这里，或点击选择文件';
    els.dropText.style.color = '';
  }

  function clearImage() {
    state.imageBase64 = '';
    state.dataUrl = '';
    state.mimeType = '';
    state.fileName = '';
    if (els.preview) els.preview.removeAttribute('src');
    if (els.previewWrap) els.previewWrap.hidden = true;
    if (els.actions) els.actions.hidden = true;
    if (els.result) els.result.hidden = true;
    if (els.resultChat) els.resultChat.hidden = true;
    if (els.cardsStream) els.cardsStream.innerHTML = '';
    if (els.fileInput) els.fileInput.value = '';
    resetDropText();
  }

  function handleFile(file) {
    if (!isAcceptedType(file)) {
      showDropError('仅支持 PNG、JPG、WEBP 格式');
      return;
    }

    var reader = new FileReader();
    reader.onerror = function () {
      showDropError('读取文件失败');
    };
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      // data:image/png;base64,XXXX
      var match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
      if (!match) {
        showDropError('无法解析图片数据');
        return;
      }
      state.mimeType = match[1];
      state.imageBase64 = match[2];
      state.dataUrl = dataUrl;
      state.fileName = file.name || '';

      if (els.preview) els.preview.src = dataUrl;
      if (els.previewWrap) els.previewWrap.hidden = false;
      if (els.actions) els.actions.hidden = false;
      if (els.result) els.result.hidden = true;
      if (els.resultChat) els.resultChat.hidden = true;
    };
    reader.readAsDataURL(file);
  }

  // ===== 流式结果渲染 =====

  function ensureMarkdownHost() {
    if (!els.cardsStream) return null;
    var host = els.cardsStream.querySelector('.image-markdown-output');
    if (!host) {
      host = document.createElement('div');
      host.className = 'image-markdown-output';
      els.cardsStream.appendChild(host);
    }
    return host;
  }

  function renderBuffer() {
    state.renderScheduled = false;
    var host = ensureMarkdownHost();
    if (!host) return;
    if (window.ExposedMarkdown && typeof window.ExposedMarkdown.render === 'function') {
      host.innerHTML = window.ExposedMarkdown.render(state.tokenBuffer);
    } else {
      host.textContent = state.tokenBuffer;
    }
    // 自动滚动到底部，方便观察流式输出。
    if (els.result) {
      els.result.scrollTop = els.result.scrollHeight;
    }
  }

  function scheduleRender() {
    if (state.renderScheduled) return;
    state.renderScheduled = true;
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(renderBuffer);
    } else {
      setTimeout(renderBuffer, 30);
    }
  }

  function unsubscribeStream() {
    if (state.unsubToken) { try { state.unsubToken(); } catch (_e) { /* listener already gone */ } state.unsubToken = null; }
    if (state.unsubDone) { try { state.unsubDone(); } catch (_e) { /* listener already gone */ } state.unsubDone = null; }
    if (state.unsubError) { try { state.unsubError(); } catch (_e) { /* listener already gone */ } state.unsubError = null; }
  }

  function setAnalyzingUI(isOn) {
    state.analyzing = isOn;
    if (els.analyzeBtn) els.analyzeBtn.disabled = isOn;
    if (els.resultTag) {
      els.resultTag.textContent = isOn ? '分析中…' : '分析完成';
    }
  }

  function startAnalysis() {
    if (state.analyzing) return;
    if (!state.imageBase64 || !state.mimeType) {
      showDropError('请先选择一张图片');
      return;
    }

    // 重置结果区
    state.tokenBuffer = '';
    if (els.cardsStream) els.cardsStream.innerHTML = '';
    var host = ensureMarkdownHost();
    if (host) host.innerHTML = '';
    if (els.result) els.result.hidden = false;
    if (els.resultChat) els.resultChat.hidden = true;
    setAnalyzingUI(true);

    // 先订阅 token/done/error，再发起 analyze，避免漏掉首帧。
    unsubscribeStream();
    if (!window.exposed || !window.exposed.image) {
      failWith('image_bridge_unavailable', '图片分析桥接未就绪');
      return;
    }

    state.currentRequestId = null;

    state.unsubToken = window.exposed.image.onToken(function (token) {
      if (typeof token !== 'string') return;
      state.tokenBuffer += token;
      scheduleRender();
    });

    state.unsubDone = window.exposed.image.onDone(function (payload) {
      if (payload && payload.requestId && state.currentRequestId &&
          payload.requestId !== state.currentRequestId) {
        return; // 过期的流
      }
      setAnalyzingUI(false);
      if (els.resultChat) els.resultChat.hidden = false;
      renderBuffer(); // 确保最后一帧已渲染
      unsubscribeStream();
    });

    state.unsubError = window.exposed.image.onError(function (payload) {
      if (payload && payload.requestId && state.currentRequestId &&
          payload.requestId !== state.currentRequestId) {
        return; // 过期的流
      }
      var msg = (payload && payload.message) || 'unknown_error';
      failWith(msg, msg);
    });

    var call = window.exposed.image.analyze({
      imageBase64: state.imageBase64,
      mimeType: state.mimeType,
      prompt: '', // 主进程会用 buildImagePrompt() 兜底
    });

    Promise.resolve(call).then(function (res) {
      state.currentRequestId = (res && res.requestId) || null;
    }).catch(function (err) {
      failWith('analyze_rejected', String(err && err.message ? err.message : err) || 'analyze_failed');
    });
  }

  function failWith(code, message) {
    setAnalyzingUI(false);
    var host = ensureMarkdownHost();
    if (host) {
      host.innerHTML =
        '<p class="image-error-line">分析失败：' + escapeHtml(message) + '</p>';
    }
    if (els.resultTag) els.resultTag.textContent = '分析失败';
    if (els.result) els.result.hidden = false;
    if (els.resultChat) els.resultChat.hidden = true;
    unsubscribeStream();
  }

  // ===== 跳转到对话页追问 =====

  function askInChat() {
    if (!state.imageBase64) return;
    if (window.ExposedRouter && typeof window.ExposedRouter.navigateTo === 'function') {
      window.ExposedRouter.navigateTo('chat');
    }
    // 渲染进程的 chat 模块尚未实现 startWithImage——预留接口，存在则调用。
    if (window.ExposedChat && typeof window.ExposedChat.startWithImage === 'function') {
      try {
        window.ExposedChat.startWithImage(state.imageBase64);
      } catch (_e) { /* chat 模块自行处理 */ }
    }
  }

  // ===== 事件绑定 =====

  function bindEvents() {
    if (!els.dropZone) return;

    // 点击拖放区触发文件选择
    els.dropZone.addEventListener('click', function () {
      if (els.fileInput) els.fileInput.click();
    });

    // 阻止默认拖放行为（否则浏览器会打开图片）
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(function (evtName) {
      els.dropZone.addEventListener(evtName, function (e) {
        e.preventDefault();
        e.stopPropagation();
      });
    });

    els.dropZone.addEventListener('dragenter', function () {
      els.dropZone.classList.add('is-dragover');
    });
    els.dropZone.addEventListener('dragover', function () {
      els.dropZone.classList.add('is-dragover');
    });
    els.dropZone.addEventListener('dragleave', function (e) {
      // 仅当离开拖放区本身时移除高亮
      if (e.target === els.dropZone) {
        els.dropZone.classList.remove('is-dragover');
      }
    });
    els.dropZone.addEventListener('drop', function (e) {
      els.dropZone.classList.remove('is-dragover');
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        handleFile(files[0]);
      }
    });

    if (els.fileInput) {
      els.fileInput.addEventListener('change', function () {
        if (els.fileInput.files && els.fileInput.files.length > 0) {
          handleFile(els.fileInput.files[0]);
        }
      });
    }

    if (els.clearBtn) {
      els.clearBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        clearImage();
      });
    }

    if (els.analyzeBtn) {
      els.analyzeBtn.addEventListener('click', function () {
        startAnalysis();
      });
    }

    if (els.chatBtn) {
      els.chatBtn.addEventListener('click', function () {
        askInChat();
      });
    }

    // 粘贴图片支持——用户常见操作场景
    document.addEventListener('paste', function (e) {
      if (!els.dropZone) return;
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (item.kind === 'file' && item.type && ACCEPTED_TYPES.indexOf(item.type) !== -1) {
          var file = item.getAsFile();
          if (file) {
            handleFile(file);
            e.preventDefault();
            return;
          }
        }
      }
    });
  }

  function init() {
    cacheElements();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
