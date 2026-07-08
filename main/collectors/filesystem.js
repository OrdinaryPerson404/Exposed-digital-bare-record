const os = require('os');
const fs = require('fs');
const path = require('path');
const util = require('util');
const exec = util.promisify(require('child_process').exec);
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');

const readdir = fs.promises.readdir;
const stat = fs.promises.stat;

const DIR_TIMEOUT_MS = 3000;
const MAX_RECURSE_DEPTH = 6;

function withTimeout(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function exists(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function dirPath(name) {
  return path.join(os.userInfo().homedir, name);
}

async function countFiles(dir) {
  try {
    const entries = await readdir(dir);
    return { count: entries.length, errorCode: null };
  } catch (e) {
    return { count: null, errorCode: (e && e.code) || 'UNKNOWN' };
  }
}

function dirFailureDisplay(errorCode) {
  if (errorCode && ['EPERM', 'EACCES'].includes(errorCode)) {
    return '需要权限查看';
  }
  return '未检测';
}

async function dirSizeRecursive(dir, depth = 0) {
  if (depth > MAX_RECURSE_DEPTH) return 0;
  let total = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    try {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        total += await dirSizeRecursive(full, depth + 1);
      } else if (entry.isFile()) {
        const s = await stat(full);
        total += s.size;
      }
    } catch {
      // skip unreadable entries
    }
  }
  return total;
}

async function dirSizeWithFallback(dir) {
  const sizeBytes = await withTimeout(dirSizeRecursive(dir), DIR_TIMEOUT_MS, null);
  if (sizeBytes === null) return { bytes: null, display: '目录过大，跳过' };
  const mb = Math.round((sizeBytes / (1024 * 1024)) * 10) / 10;
  if (mb >= 1024) {
    const gb = Math.round((sizeBytes / (1024 * 1024 * 1024)) * 100) / 100;
    return { bytes: sizeBytes, display: `${gb} GB` };
  }
  return { bytes: sizeBytes, display: `${mb} MB` };
}

async function recentFilesIn(dir, n = 5) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      const s = await stat(path.join(dir, entry.name));
      files.push({ name: entry.name, mtime: s.mtimeMs });
    } catch {
      // skip
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files.slice(0, n).map((f) => f.name);
}

async function npmGlobalCount() {
  try {
    const { stdout } = await exec('npm list -g --depth=0', { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
    const lines = stdout.split(/\r?\n/).filter((l) => l.trim());
    let count = 0;
    for (const line of lines) {
      if (/^[├└]/.test(line) || /^[ +`|]/.test(line) && /[─━]/.test(line) === false) {
        if (/[a-zA-Z0-9_-]+@[0-9]/.test(line)) count++;
      }
    }
    return count;
  } catch {
    return null;
  }
}

function sshKeyExists() {
  const sshDir = path.join(os.userInfo().homedir, '.ssh');
  if (!exists(sshDir)) return false;
  const keys = ['id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa', 'id_ed25519_sk'];
  return keys.some((k) => exists(path.join(sshDir, k)));
}

function buildPowershell(cmd) {
  return 'powershell -NoProfile -NonInteractive -Command "' + cmd.replace(/"/g, '`"') + '"';
}

/** @type {CollectorModule} */
module.exports = {
  id: 'filesystem',
  category: CATEGORY.FILESYSTEM,
  platforms: ['win32', 'darwin', 'linux'],
  async collect() {
    const points = [];
    const home = os.userInfo().homedir;
    const desktop = dirPath('Desktop');
    const downloads = dirPath('Downloads');
    const documents = dirPath('Documents');

    try {
      const r = await countFiles(desktop);
      const display = r.count === null ? dirFailureDisplay(r.errorCode) : `${r.count} 项`;
      points.push(
        createDataPoint({
          id: 'fs.desktop.count',
          category: CATEGORY.FILESYSTEM,
          label: '桌面文件数',
          value: r.count,
          displayValue: display,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir(~/"Desktop").length',
          explanation: '你桌面顶层的文件与文件夹数量。数量一多，大致能看出你的文件管理习惯。',
          riskNote: r.count === null && ['EPERM', 'EACCES'].includes(r.errorCode)
            ? '此目录受系统隐私保护——像 macOS 的 TCC——未授权时读不到。'
            : undefined,
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.desktop.count',
          category: CATEGORY.FILESYSTEM,
          label: '桌面文件数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir(~/"Desktop").length',
          explanation: '桌面目录这次没读出来。',
        })
      );
    }

    try {
      const r = await countFiles(downloads);
      const display = r.count === null ? dirFailureDisplay(r.errorCode) : `${r.count} 项`;
      points.push(
        createDataPoint({
          id: 'fs.downloads.count',
          category: CATEGORY.FILESYSTEM,
          label: '下载目录文件数',
          value: r.count,
          displayValue: display,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir(~/"Downloads").length',
          explanation: '你下载目录里的文件数量。能看出你最近下载了多少、清理了多少。',
          riskNote: r.count === null && ['EPERM', 'EACCES'].includes(r.errorCode)
            ? '此目录受系统隐私保护——像 macOS 的 TCC——未授权时读不到。'
            : undefined,
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.downloads.count',
          category: CATEGORY.FILESYSTEM,
          label: '下载目录文件数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir(~/"Downloads").length',
          explanation: '下载目录这次没读出来。',
        })
      );
    }

    try {
      const r = await countFiles(documents);
      const display = r.count === null ? dirFailureDisplay(r.errorCode) : `${r.count} 项`;
      points.push(
        createDataPoint({
          id: 'fs.documents.count',
          category: CATEGORY.FILESYSTEM,
          label: '文档目录文件数',
          value: r.count,
          displayValue: display,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir(~/"Documents").length',
          explanation: '你文档目录里的文件数量。能反映出你个人文档的规模。',
          riskNote: r.count === null && ['EPERM', 'EACCES'].includes(r.errorCode)
            ? '此目录受系统隐私保护——像 macOS 的 TCC——未授权时读不到。'
            : undefined,
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.documents.count',
          category: CATEGORY.FILESYSTEM,
          label: '文档目录文件数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir(~/"Documents").length',
          explanation: '文档目录这次没读出来。',
        })
      );
    }

    try {
      const sizes = await Promise.all([
        dirSizeWithFallback(desktop),
        dirSizeWithFallback(downloads),
        dirSizeWithFallback(documents),
      ]);
      const parts = [
        sizes[0] && sizes[0].bytes !== null ? `桌面 ${sizes[0].display}` : '桌面 目录过大，跳过',
        sizes[1] && sizes[1].bytes !== null ? `下载 ${sizes[1].display}` : '下载 目录过大，跳过',
        sizes[2] && sizes[2].bytes !== null ? `文档 ${sizes[2].display}` : '文档 目录过大，跳过',
      ];
      const totalBytes = sizes.reduce((sum, s) => (s && s.bytes ? sum + s.bytes : sum), 0);
      points.push(
        createDataPoint({
          id: 'fs.userdir.sizes',
          category: CATEGORY.FILESYSTEM,
          label: '各用户目录大小',
          value: totalBytes,
          displayValue: parts.join(' / '),
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir + fs.stat (recursive, 3s timeout)',
          explanation: '桌面、下载、文档三个目录的占用空间。超过 3 秒没统计完的——直接跳过。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.userdir.sizes',
          category: CATEGORY.FILESYSTEM,
          label: '各用户目录大小',
          value: null,
          displayValue: '目录过大，跳过',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir + fs.stat (recursive, 3s timeout)',
          explanation: '目录大小这次没统计出来。',
        })
      );
    }

    try {
      const existsFlag = exists(path.join(home, '.gitconfig'));
      points.push(
        createDataPoint({
          id: 'fs.gitconfig',
          category: CATEGORY.FILESYSTEM,
          label: 'Git 配置存在',
          value: existsFlag,
          displayValue: existsFlag ? '存在' : '不存在',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.existsSync(~/.gitconfig)',
          explanation: '我们只看了 ~/.gitconfig 是否存在，没有读取它的内容。它存在，通常意味着这台机器配置过 Git 身份。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.gitconfig',
          category: CATEGORY.FILESYSTEM,
          label: 'Git 配置存在',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.existsSync(~/.gitconfig)',
          explanation: 'Git 配置这次没检测出来。',
        })
      );
    }

    try {
      const existsFlag = sshKeyExists();
      points.push(
        createDataPoint({
          id: 'fs.ssh.keys',
          category: CATEGORY.FILESYSTEM,
          label: 'SSH 密钥存在',
          value: existsFlag,
          displayValue: existsFlag ? '存在' : '不存在',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.existsSync(~/.ssh/id_rsa|id_ed25519|...)',
          explanation: '我们只看了 ~/.ssh 下的常见私钥文件是否存在，绝不读取内容。私钥一旦泄露，等同于服务器沦陷。',
          riskNote: '我们只看了文件名是否存在，没碰任何密钥内容。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.ssh.keys',
          category: CATEGORY.FILESYSTEM,
          label: 'SSH 密钥存在',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.existsSync(~/.ssh/...)',
          explanation: 'SSH 密钥这次没检测出来。',
        })
      );
    }

    try {
      const existsFlag = exists(path.join(home, '.aws'));
      points.push(
        createDataPoint({
          id: 'fs.aws.config',
          category: CATEGORY.FILESYSTEM,
          label: 'AWS 配置存在',
          value: existsFlag,
          displayValue: existsFlag ? '存在' : '不存在',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.existsSync(~/.aws)',
          explanation: '我们只看了 ~/.aws 目录是否存在，没读取里面的内容。它存在，通常意味着这台机器配置过 AWS 凭据。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.aws.config',
          category: CATEGORY.FILESYSTEM,
          label: 'AWS 配置存在',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.MEDIUM,
          sourceApi: 'fs.existsSync(~/.aws)',
          explanation: 'AWS 配置这次没检测出来。',
        })
      );
    }

    try {
      const existsFlag = exists(path.join(home, '.docker'));
      points.push(
        createDataPoint({
          id: 'fs.docker.config',
          category: CATEGORY.FILESYSTEM,
          label: 'Docker 配置存在',
          value: existsFlag,
          displayValue: existsFlag ? '存在' : '不存在',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.existsSync(~/.docker)',
          explanation: '我们只看了 ~/.docker 目录是否存在。它存在，通常意味着这台机器用过容器化的工作流。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.docker.config',
          category: CATEGORY.FILESYSTEM,
          label: 'Docker 配置存在',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.existsSync(~/.docker)',
          explanation: 'Docker 配置这次没检测出来。',
        })
      );
    }

    try {
      const count = await npmGlobalCount();
      points.push(
        createDataPoint({
          id: 'fs.npm.global',
          category: CATEGORY.FILESYSTEM,
          label: 'npm 全局包数',
          value: count,
          displayValue: count === null ? '未检测' : `${count} 个`,
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'npm list -g --depth=0',
          explanation: '这台机器装了多少个全局 npm 包。能看出你 Node 开发环境的复杂程度。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.npm.global',
          category: CATEGORY.FILESYSTEM,
          label: 'npm 全局包数',
          value: null,
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'npm list -g --depth=0',
          explanation: 'npm 全局包这次没统计出来。',
        })
      );
    }

    try {
      const recent = await recentFilesIn(desktop, 5);
      points.push(
        createDataPoint({
          id: 'fs.recent.files',
          category: CATEGORY.FILESYSTEM,
          label: '最近修改的文件名（前 5）',
          value: recent,
          displayValue: recent.length > 0 ? recent.join('、') : '未检测到',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir + fs.stat (mtime sort)',
          explanation: '你桌面最近改过的 5 个文件名。我们只展示文件名，不含路径，绝不读取内容。',
        })
      );
    } catch {
      points.push(
        createDataPoint({
          id: 'fs.recent.files',
          category: CATEGORY.FILESYSTEM,
          label: '最近修改的文件名（前 5）',
          value: [],
          displayValue: '未检测',
          sensitivity: SENSITIVITY.LOW,
          sourceApi: 'fs.readdir + fs.stat (mtime sort)',
          explanation: '最近修改的文件这次没检测出来。',
        })
      );
    }

    return points;
  },
};
