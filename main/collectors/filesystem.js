const os = require('os');
const fs = require('fs');
const path = require('path');
const { createDataPoint, CATEGORY, SENSITIVITY } = require('../../shared/types');
const { runShell } = require('../utils/exec');
const { exists, withTimeout } = require('../utils/platform');

const readdir = fs.promises.readdir;
const stat = fs.promises.stat;

const DIR_TIMEOUT_MS = 3000;
const MAX_RECURSE_DEPTH = 6;
const MAX_FILES_STAT = 20000;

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

async function dirSizeRecursive(dir, depth, counter) {
  if (depth > MAX_RECURSE_DEPTH) return 0;
  if (counter.count > MAX_FILES_STAT) return 0;
  let total = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    return 0;
  }
  for (const entry of entries) {
    if (counter.count > MAX_FILES_STAT) return 0;
    const full = path.join(dir, entry.name);
    try {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        total += await dirSizeRecursive(full, depth + 1, counter);
      } else if (entry.isFile()) {
        counter.count++;
        const s = await stat(full);
        total += s.size;
      }
    } catch (e) {
      // skip unreadable entries
    }
  }
  return total;
}

async function dirSizeWithFallback(dir) {
  const counter = { count: 0 };
  const sizeBytes = await withTimeout(dirSizeRecursive(dir, 0, counter), DIR_TIMEOUT_MS, null);
  if (sizeBytes === null || counter.count > MAX_FILES_STAT) {
    return { bytes: null, display: '目录过大，跳过' };
  }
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
  } catch (e) {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      const s = await stat(path.join(dir, entry.name));
      files.push({ name: entry.name, mtime: s.mtimeMs });
    } catch (e) {
      // skip
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  return files.slice(0, n).map((f) => f.name);
}

async function npmGlobalCount() {
  const r = await runShell('npm list -g --depth=0', { maxBuffer: 4 * 1024 * 1024 });
  if (!r.ok) return null;
  const lines = r.stdout.split(/\r?\n/).filter((l) => l.trim());
  let count = 0;
  for (const line of lines) {
    if (/^[├└]/.test(line) || /^[ +`|]/.test(line) && /[─━]/.test(line) === false) {
      if (/[a-zA-Z0-9_-]+@[0-9]/.test(line)) count++;
    }
  }
  return count;
}

function sshKeyExists() {
  const sshDir = path.join(os.userInfo().homedir, '.ssh');
  if (!exists(sshDir)) return false;
  const keys = ['id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa', 'id_ed25519_sk'];
  return keys.some((k) => exists(path.join(sshDir, k)));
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
          explanation: '你的桌面、下载、文档目录下有多少个文件——文件数越多，可能说明你很少整理，或者工作频繁。桌面上有几百个文件，通常是"不整理星人"；桌面空空如也，可能是极简主义者或强迫症。',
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
          explanation: '你的下载目录文件数——能看出你最近下载了多少、清理了多少。下载目录几十 GB，可能经常下载大文件。',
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
          explanation: '你的文档目录文件数——能反映出你个人文档的规模。文档目录几 GB 且以 .docx/.pdf 为主，可能是文职或学生。',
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
          explanation: '这些目录占用了多大磁盘空间——进一步刻画你的数据量。下载目录几十 GB，可能经常下载大文件；文档目录几 GB 且以 .docx/.pdf 为主，可能是文职或学生。',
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
          explanation: '你是否有 Git 全局配置文件——说明你是不是开发者，或至少用过 Git。有 .gitconfig 几乎可以确定你在做软件开发或写作。',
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
          explanation: '你是否有 SSH 密钥——我们只知道"有"还是"没有"，绝不读取任何密钥内容。但这已足以判断你是否管理远程服务器。有 SSH 密钥的人，70% 以上是开发者或运维人员。',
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
          explanation: '你是否有 AWS 配置文件——同样只判断存在性，暗示你是否在用云服务。有 .aws 目录的人，几乎可以断定在从事云计算相关工作。',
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
          explanation: '你是否有 Docker 配置文件——暗示你接触容器技术。有 .docker 目录，说明你已经把容器化作为日常工具。',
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
          explanation: '你全局安装了多少个 npm 包——反映出你的 Node.js 开发生态活跃度。超过 100 个全局包，很可能是全职 Node 开发者。',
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
          explanation: '你最近修改过的几个文件名——只展示文件名，不包含路径，不读取内容，但也能让人窥见你在忙什么项目。财报2024.xlsx、毕业论文_终稿.docx、kubernetes-deploy.yaml——光是文件名就能猜出你在做的事。',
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
