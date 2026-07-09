'use strict';

let appStartTime = Date.now();

function setAppStartTime(t) {
  if (typeof t === 'number' && Number.isFinite(t)) {
    appStartTime = t;
  }
}

function getAppStartTime() {
  return appStartTime;
}

module.exports = { setAppStartTime, getAppStartTime };
