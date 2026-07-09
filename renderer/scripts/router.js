(function () {
  var PAGE_IDS = ['dashboard', 'scan', 'reports', 'image-analysis', 'chat', 'settings'];
  var currentPage = 'dashboard';
  var listeners = [];

  function navigateTo(pageId) {
    if (!PAGE_IDS.includes(pageId)) return;
    if (pageId === currentPage) return;

    document.querySelectorAll('.page').forEach(function (el) {
      el.classList.remove('is-active');
    });
    var target = document.getElementById('page-' + pageId);
    if (target) target.classList.add('is-active');

    document.querySelectorAll('.nav-item').forEach(function (el) {
      el.classList.remove('is-active');
    });
    var navItem = document.querySelector('.nav-item[data-page="' + pageId + '"]');
    if (navItem) navItem.classList.add('is-active');

    currentPage = pageId;

    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](pageId); } catch (e) { /* ignore */ }
    }
  }

  function getCurrentPage() {
    return currentPage;
  }

  function onPageChange(callback) {
    if (typeof callback === 'function') listeners.push(callback);
    return function () {
      var idx = listeners.indexOf(callback);
      if (idx !== -1) listeners.splice(idx, 1);
    };
  }

  function init() {
    document.querySelectorAll('.nav-item[data-page]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        navigateTo(el.getAttribute('data-page'));
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.ExposedRouter = {
    navigateTo: navigateTo,
    getCurrentPage: getCurrentPage,
    onPageChange: onPageChange,
  };
})();
