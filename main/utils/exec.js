'use strict';

const { promisify } = require('util');
const { exec, execFile } = require('child_process');

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

function buildPowershell(cmd) {
  return 'powershell -NoProfile -NonInteractive -Command "' + cmd.replace(/"/g, '`"') + '"';
}

function escapePosixArg(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

function isValidUsername(name) {
  return typeof name === 'string' && /^[a-zA-Z0-9._-]+$/.test(name) && name.length <= 128;
}

async function runShell(cmd, opts = {}) {
  try {
    const { stdout, stderr } = await execAsync(cmd, { windowsHide: true, ...opts });
    return { ok: true, stdout: (stdout || '').trim(), stderr: (stderr || '').trim() };
  } catch (err) {
    return { ok: false, stdout: '', stderr: '', err };
  }
}

async function runFile(file, args, opts = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      windowsHide: true,
      shell: false,
      ...opts,
    });
    return { ok: true, stdout: (stdout || '').trim(), stderr: (stderr || '').trim() };
  } catch (err) {
    return { ok: false, stdout: '', stderr: '', err };
  }
}

module.exports = { buildPowershell, escapePosixArg, isValidUsername, runShell, runFile };
