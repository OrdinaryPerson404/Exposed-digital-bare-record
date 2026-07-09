'use strict';

const fs = require('fs');

function exists(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function withTimeout(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

module.exports = { exists, withTimeout };
