(function () {
  // ===== Chat page =====
  // 多轮对话页面：历史列表、新建、发送/流式渲染、模型选择、上下文接力。
  // 通过 window.exposed.chat（preload bridge）与主进程通信。

  var DEFAULT_MODEL = 'deepseek-chat';

  var refs = {};
  var state = {
    conversationId: null,
    messages: [],
    context: null,
    isStreaming: false,
    assistantBuffer: '',
    assistantBodyEl: null,
  };
  var unsubs = { token: null, done: null, error: null };

  function ensureRefs() {
    refs.sidebar = document.getElementById('chat-sidebar');
    refs.newBtn = document.getElementById('chat-new-btn');
    refs.historyList = document.getElementById('chat-history-list');
    refs.historyEmpty = document.getElementById('chat-history-empty');
    refs.messages = document.getElementById('chat-messages');
    refs.welcome = document.getElementById('chat-welcome');
    refs.modelDropdown = document.getElementById('chat-model-dropdown');
    refs.input = document.getElementById('chat-input');
    refs.sendBtn = document.getElementById('chat-send-btn');
  }

  function init() {
    ensureRefs();
    if (!refs.messages) return;
    bindEvents();
    registerStreamHandlers();
    loadHistoryList().then(renderHistoryList).catch(function () { /* ignore */ });
  }

  function bindEvents() {
    if (refs.newBtn) {
      refs.newBtn.addEventListener('click', startNewConversation);
    }
    if (refs.sendBtn) {
      refs.sendBtn.addEventListener('click', sendMessage);
    }
    if (refs.input) {
      refs.input.addEventListener('input', autoGrow);
      refs.input.addEventListener('keydown', onInputKey);
    }
    if (window.ExposedRouter && typeof window.ExposedRouter.onPageChange === 'function') {
      window.ExposedRouter.onPageChange(onPageChange);
    }
    // 上下文接力：报告页/图片页的“在对话中追问”按钮派发此事件。
    window.addEventListener('exposed:chat-context', onContextEvent);
  }

  function registerStreamHandlers() {
    var bridge = window.exposed && window.exposed.chat;
    if (!bridge) return;
    if (typeof bridge.onToken === 'function') unsubs.token = bridge.onToken(onToken);
    if (typeof bridge.onDone === 'function') unsubs.done = bridge.onDone(onDone);
    if (typeof bridge.onError === 'function') unsubs.error = bridge.onError(onStreamError);
  }

  // ---------- 输入区 ----------

  function autoGrow() {
    if (!refs.input) return;
    refs.input.style.height = 'auto';
    refs.input.style.height = Math.min(refs.input.scrollHeight, 160) + 'px';
    updateSendBtn();
  }

  function updateSendBtn() {
    if (!refs.sendBtn) return;
    var hasText = refs.input && refs.input.value.trim().length > 0;
    refs.sendBtn.disabled = !hasText || state.isStreaming;
  }

  function onInputKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  // ---------- 对话流程 ----------

  function startNewConversation() {
    state.conversationId = null;
    state.messages = [];
    state.context = null;
    renderMessages();
    showWelcome();
    setActiveHistoryItem(null);
    if (refs.input) {
      refs.input.value = '';
      autoGrow();
      refs.input.focus();
    }
  }

  function showWelcome() {
    if (refs.welcome) refs.welcome.style.display = '';
  }
  function hideWelcome() {
    if (refs.welcome) refs.welcome.style.display = 'none';
  }

  function sendMessage() {
    if (state.isStreaming) return;
    if (!refs.input) return;
    var text = refs.input.value.trim();
    if (!text) return;

    refs.input.value = '';
    autoGrow();
    hideWelcome();

    var userMsg = { role: 'user', content: text, timestamp: Date.now() };
    state.messages.push(userMsg);
    appendMessageEl('user', text);

    // 助手回复占位
    state.assistantBuffer = '';
    var el = appendMessageEl('assistant', '');
    state.assistantBodyEl = el ? el.querySelector('.chat-message-body') : null;
    if (state.assistantBodyEl) state.assistantBodyEl.classList.add('chat-message-typing');

    state.isStreaming = true;
    updateSendBtn();

    var payload = {
      messages: state.messages.map(function (m) {
        return { role: m.role, content: m.content };
      }),
      model: (refs.modelDropdown && refs.modelDropdown.value) || DEFAULT_MODEL,
      context: state.context,
      conversationId: state.conversationId,
    };

    window.exposed.chat
      .send(payload)
      .then(function (res) {
        if (res && res.conversationId) state.conversationId = res.conversationId;
      })
      .catch(function (e) {
        onStreamError({ message: String(e && e.message ? e.message : e) || '发送失败' });
      });
  }

  function onToken(token) {
    if (!token) return;
    state.assistantBuffer += token;
    if (state.assistantBodyEl) {
      state.assistantBodyEl.textContent = state.assistantBuffer;
      scrollToBottom();
    }
  }

  function onDone(payload) {
    if (payload && payload.conversationId) {
      state.conversationId = payload.conversationId;
    }
    state.messages.push({
      role: 'assistant',
      content: state.assistantBuffer,
      timestamp: Date.now(),
    });
    if (state.assistantBodyEl) {
      state.assistantBodyEl.classList.remove('chat-message-typing');
    }
    state.assistantBodyEl = null;
    state.assistantBuffer = '';
    state.isStreaming = false;
    updateSendBtn();
    loadHistoryList().then(renderHistoryList).catch(function () { /* ignore */ });
    if (refs.input) refs.input.focus();
  }

  function onStreamError(payload) {
    if (state.assistantBodyEl) {
      state.assistantBodyEl.classList.remove('chat-message-typing');
      if (!state.assistantBuffer) {
        state.assistantBodyEl.textContent = '（出错了：' +
          ((payload && payload.message) || '未知错误') + '）';
      }
      state.assistantBodyEl.classList.add('chat-message-error');
    }
    state.assistantBodyEl = null;
    state.assistantBuffer = '';
    state.isStreaming = false;
    updateSendBtn();
  }

  // ---------- 渲染 ----------

  function renderMessages() {
    if (!refs.messages) return;
    var bubbles = refs.messages.querySelectorAll('.chat-message');
    bubbles.forEach(function (b) { b.remove(); });
    for (var i = 0; i < state.messages.length; i++) {
      var m = state.messages[i];
      appendMessageEl(m.role, m.content);
    }
    if (state.messages.length > 0) hideWelcome();
    else showWelcome();
  }

  function appendMessageEl(role, content) {
    if (!refs.messages) return null;
    var el = document.createElement('div');
    el.className = 'chat-message chat-message-' + role;
    var body = document.createElement('div');
    body.className = 'chat-message-body';
    body.textContent = content || '';
    el.appendChild(body);
    refs.messages.appendChild(el);
    scrollToBottom();
    return el;
  }

  function scrollToBottom() {
    if (refs.messages) refs.messages.scrollTop = refs.messages.scrollHeight;
  }

  // ---------- 历史列表 ----------

  function loadHistoryList() {
    return window.exposed.chat.historyList().then(function (items) {
      return Array.isArray(items) ? items : [];
    });
  }

  function renderHistoryList(items) {
    if (!refs.historyList) return;
    // 清掉旧条目，保留空状态占位
    var prev = refs.historyList.querySelectorAll('.chat-history-item');
    prev.forEach(function (el) { el.remove(); });

    if (!items || items.length === 0) {
      if (refs.historyEmpty) refs.historyEmpty.style.display = '';
      return;
    }
    if (refs.historyEmpty) refs.historyEmpty.style.display = 'none';

    for (var i = 0; i < items.length; i++) {
      refs.historyList.appendChild(buildHistoryItem(items[i]));
    }
  }

  function buildHistoryItem(item) {
    var el = document.createElement('div');
    el.className = 'chat-history-item';
    if (item.id === state.conversationId) el.classList.add('is-active');
    el.setAttribute('data-id', item.id);

    var title = document.createElement('div');
    title.className = 'chat-history-item-title';
    title.textContent = item.title || '新对话';

    var meta = document.createElement('div');
    meta.className = 'chat-history-item-meta';
    meta.textContent = formatTime(item.updatedAt || item.createdAt);

    var del = document.createElement('button');
    del.className = 'chat-history-item-delete';
    del.type = 'button';
    del.textContent = '×';
    del.title = '删除';
    del.addEventListener('click', function (e) {
      e.stopPropagation();
      deleteHistory(item.id);
    });

    el.appendChild(title);
    el.appendChild(meta);
    el.appendChild(del);
    el.addEventListener('click', function () { loadConversation(item.id); });
    return el;
  }

  function setActiveHistoryItem(id) {
    if (!refs.historyList) return;
    var nodes = refs.historyList.querySelectorAll('.chat-history-item');
    nodes.forEach(function (el) {
      if (el.getAttribute('data-id') === id) el.classList.add('is-active');
      else el.classList.remove('is-active');
    });
  }

  function loadConversation(id) {
    window.exposed.chat
      .historyLoad(id)
      .then(function (conv) {
        if (!conv || !conv.id) return;
        state.conversationId = conv.id;
        state.messages = Array.isArray(conv.messages) ? conv.messages : [];
        state.context = conv.context || null;
        if (conv.model && refs.modelDropdown) refs.modelDropdown.value = conv.model;
        renderMessages();
        setActiveHistoryItem(conv.id);
        scrollToBottom();
      })
      .catch(function () { /* ignore */ });
  }

  function deleteHistory(id) {
    window.exposed.chat
      .historyDelete(id)
      .then(function () {
        if (id === state.conversationId) startNewConversation();
        return loadHistoryList();
      })
      .then(renderHistoryList)
      .catch(function () { /* ignore */ });
  }

  function formatTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  // ---------- 路由 & 上下文接力 ----------

  function onPageChange(pageId) {
    if (pageId === 'chat') {
      loadHistoryList().then(renderHistoryList).catch(function () { /* ignore */ });
      scrollToBottom();
    }
  }

  function onContextEvent(e) {
    var detail = e && e.detail;
    if (!detail) return;
    state.context = detail;
    if (detail.type === 'report' && detail.reportId) {
      prefillInput('关于这份报告，我想了解：');
    } else if (detail.type === 'image' && detail.data) {
      prefillInput('关于这张图片，我想了解：');
    }
  }

  function prefillInput(text) {
    if (!refs.input) return;
    refs.input.value = text;
    autoGrow();
    refs.input.focus();
    // 选中末尾，便于直接续写
    var len = refs.input.value.length;
    try {
      refs.input.setSelectionRange(len, len);
    } catch (err) { /* some inputs don't support selection */ }
  }

  function startWithReport(reportId) {
    state.context = { type: 'report', reportId: reportId };
    if (window.ExposedRouter) window.ExposedRouter.navigateTo('chat');
    prefillInput('关于这份报告，我想了解：');
  }

  function startWithImage(imageData) {
    state.context = { type: 'image', data: imageData };
    if (window.ExposedRouter) window.ExposedRouter.navigateTo('chat');
    prefillInput('关于这张图片，我想了解：');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.ExposedChat = {
    startWithReport: startWithReport,
    startWithImage: startWithImage,
  };
})();
