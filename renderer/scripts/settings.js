(function () {
  // Settings page: loads AI / image provider config from the preload bridge
  // and persists edits via window.exposed.settings.set(). Falls back to a
  // no-op when the preload bridge (or its settings slice) is unavailable.

  var STATUS_FADE_MS = 2000;
  var STATUS_SUCCESS = '已保存';
  var STATUS_ERROR = '保存失败';
  var STATUS_SAVING = '保存中…';

  function init() {
    var providerSelect = document.getElementById('settings-ai-provider');
    var modelInput = document.getElementById('settings-ai-model');
    var baseUrlInput = document.getElementById('settings-ai-baseurl');
    var apiKeyInput = document.getElementById('settings-ai-apikey');
    var imageModelInput = document.getElementById('settings-image-model');
    var imageBaseUrlInput = document.getElementById('settings-image-baseurl');
    var imageApiKeyInput = document.getElementById('settings-image-apikey');
    var saveBtn = document.getElementById('settings-save-btn');
    var statusEl = document.getElementById('settings-save-status');

    // Preload bridge missing entirely, or settings slice not exposed yet.
    if (!window.exposed || !window.exposed.settings) return;

    loadCurrentSettings();
    wireSaveButton();

    function loadCurrentSettings() {
      window.exposed.settings
        .get()
        .then(function (settings) {
          if (!settings) return;
          if (settings.ai) {
            if (providerSelect) {
              providerSelect.value = settings.ai.provider || 'deepseek';
            }
            if (modelInput) modelInput.value = settings.ai.model || '';
            if (baseUrlInput) baseUrlInput.value = settings.ai.baseUrl || '';
            if (apiKeyInput) apiKeyInput.value = settings.ai.apiKey || '';
          }
          if (settings.image) {
            if (imageModelInput) imageModelInput.value = settings.image.model || '';
            if (imageBaseUrlInput) imageBaseUrlInput.value = settings.image.baseUrl || '';
            if (imageApiKeyInput) imageApiKeyInput.value = settings.image.apiKey || '';
          }
        })
        .catch(function () {
          // Ignore load errors: keep the form empty so the user can enter fresh values.
        });
    }

    function wireSaveButton() {
      if (!saveBtn) return;
      saveBtn.addEventListener('click', function () {
        var config = {
          ai: {
            provider: providerSelect ? providerSelect.value : 'deepseek',
            model: modelInput ? modelInput.value : '',
            baseUrl: baseUrlInput ? baseUrlInput.value : '',
            apiKey: apiKeyInput ? apiKeyInput.value : '',
          },
          image: {
            provider: 'deepseek',
            model: imageModelInput ? imageModelInput.value : '',
            baseUrl: imageBaseUrlInput ? imageBaseUrlInput.value : '',
            apiKey: imageApiKeyInput ? imageApiKeyInput.value : '',
          },
        };

        showStatus(STATUS_SAVING, 'muted');

        window.exposed.settings
          .set(config)
          .then(function () {
            showStatus(STATUS_SUCCESS, 'success');
          })
          .catch(function () {
            showStatus(STATUS_ERROR, 'error');
          });
      });
    }

    function showStatus(text, type) {
      if (!statusEl) return;
      statusEl.textContent = text;
      statusEl.style.color =
        type === 'success'
          ? 'var(--accent)'
          : type === 'error'
            ? 'var(--danger)'
            : 'var(--muted)';

      if (type === 'success') {
        setTimeout(function () {
          if (statusEl.textContent === STATUS_SUCCESS) statusEl.textContent = '';
        }, STATUS_FADE_MS);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
