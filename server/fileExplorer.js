import fs from 'node:fs/promises';
import path from 'node:path';
import { isSubpathSafe } from './config.js';
import { runGit } from './gitService.js';

const STATUS_PRIORITY = {
  conflicted: 6,
  modified: 5,
  deleted: 4,
  staged: 3,
  untracked: 2,
  synced: 1,
  ignored: 0,
};

function higherPriority(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (STATUS_PRIORITY[b] ?? 0) > (STATUS_PRIORITY[a] ?? 0) ? b : a;
}

function toPosix(relPath) {
  return relPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

function classifyPorcelainV1(xy) {
  const x = xy[0];
  const y = xy[1];
  if (x === '!' && y === '!') return 'ignored';
  if (x === '?' && y === '?') return 'untracked';
  if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) {
    return 'conflicted';
  }
  if (y === 'D' || (x === 'D' && y === ' ')) return 'deleted';
  if (y !== ' ' && y !== '?') return 'modified';
  if (x !== ' ') return 'staged';
  return 'synced';
}

async function getGitFileStatusMap(repoPath) {
  const exactMap = new Map();
  const ignoredPrefixes = [];
  const folderAgg = new Map();

  try {
    const { stdout } = await runGit(repoPath, ['status', '--porcelain=v1', '--ignored', '-uall', '-z']);
    const tokens = stdout.split('\0');

    for (let i = 0; i < tokens.length; i++) {
      const entry = tokens[i];
      if (!entry || entry.length < 4) continue;
      const xy = entry.slice(0, 2);
      let filePath = toPosix(entry.slice(3));

      // Renames/copies emit an extra token for the original path in -z mode
      if (xy[0] === 'R' || xy[0] === 'C') {
        i += 1;
      }

      const status = classifyPorcelainV1(xy);
      if (filePath.endsWith('/')) {
        const cleanDir = filePath.slice(0, -1);
        exactMap.set(cleanDir, status);
        if (status === 'ignored') {
          ignoredPrefixes.push(cleanDir + '/');
        }
        propagateUp(folderAgg, cleanDir, status);
      } else {
        exactMap.set(filePath, status);
        propagateUp(folderAgg, filePath, status);
      }
    }
  } catch {
    // Return empty maps if git status fails
  }

  return { exactMap, ignoredPrefixes, folderAgg };
}

function propagateUp(folderAgg, posixPath, status) {
  let idx = posixPath.lastIndexOf('/');
  while (idx > 0) {
    const parent = posixPath.slice(0, idx);
    const prev = folderAgg.get(parent);
    folderAgg.set(parent, higherPriority(prev, status));
    idx = parent.lastIndexOf('/');
  }
}

function isIgnoredByPrefix(posixRelPath, ignoredPrefixes) {
  for (const prefix of ignoredPrefixes) {
    if (posixRelPath === prefix.slice(0, -1) || posixRelPath.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

export async function listDirectory(rootPath, subpath = '', isGitRepo = true) {
  const resolvedRoot = path.resolve(rootPath);
  const targetDir = subpath ? path.resolve(resolvedRoot, subpath) : resolvedRoot;

  if (!isSubpathSafe(resolvedRoot, targetDir)) {
    throw new Error('Requested path is outside the target folder.');
  }

  const stat = await fs.stat(targetDir);
  if (!stat.isDirectory()) {
    throw new Error('Target path is not a directory.');
  }

  const dirents = await fs.readdir(targetDir, { withFileTypes: true });
  const filteredDirents = dirents.filter((d) => d.name !== '.git');

  let statusInfo = null;
  let trackedPrefixes = null;

  if (isGitRepo) {
    statusInfo = await getGitFileStatusMap(resolvedRoot);
    // Check if directory entries under subpath have tracked files so we distinguish
    // completely ignored folders from synced folders that contain ignored subfolders
    const relPrefix = subpath ? toPosix(subpath) + '/' : '';
    try {
      const args = relPrefix
        ? ['ls-files', '--', relPrefix]
        : ['ls-files'];
      const { stdout } = await runGit(resolvedRoot, args);
      trackedPrefixes = new Set();
      for (const line of stdout.split(/\r?\n/)) {
        if (!line) continue;
        const posix = toPosix(line);
        const remainder = relPrefix && posix.startsWith(relPrefix) ? posix.slice(relPrefix.length) : posix;
        const firstSeg = remainder.split('/')[0];
        if (firstSeg) trackedPrefixes.add(firstSeg.toLowerCase());
      }
    } catch {
      trackedPrefixes = new Set();
    }
  }

  const entries = await Promise.all(
    filteredDirents.map(async (dirent) => {
      const fullPath = path.join(targetDir, dirent.name);
      const relPosix = toPosix(path.relative(resolvedRoot, fullPath));
      const isDirectory = dirent.isDirectory();

      let size = null;
      let mtime = null;
      try {
        const s = await fs.stat(fullPath);
        size = isDirectory ? null : s.size;
        mtime = s.mtime.toISOString();
      } catch {
        // Ignore stat errors for broken symlinks etc.
      }

      let status = 'out_of_git';
      if (isGitRepo && statusInfo) {
        if (isDirectory) {
          if (statusInfo.exactMap.get(relPosix) === 'ignored' || isIgnoredByPrefix(relPosix, statusInfo.ignoredPrefixes)) {
            status = 'ignored';
          } else {
            const agg = statusInfo.folderAgg.get(relPosix);
            const hasTracked = trackedPrefixes?.has(dirent.name.toLowerCase());
            if (hasTracked) {
              if (agg === 'untracked') {
                status = 'synced_with_untracked';
              } else if (agg && agg !== 'ignored') {
                status = agg;
              } else {
                status = 'synced';
              }
            } else if (agg && agg !== 'ignored') {
              status = agg;
            } else if (agg === 'ignored') {
              status = 'ignored';
            } else {
              status = 'untracked';
            }
          }
        } else {
          if (statusInfo.exactMap.has(relPosix)) {
            status = statusInfo.exactMap.get(relPosix);
          } else if (isIgnoredByPrefix(relPosix, statusInfo.ignoredPrefixes)) {
            status = 'ignored';
          } else {
            status = 'synced';
          }
        }
      }

      return {
        name: dirent.name,
        relativePath: relPosix,
        isDirectory,
        size,
        mtime,
        status,
      };
    })
  );

  entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  const normalizedSubpath = toPosix(path.relative(resolvedRoot, targetDir));

  return {
    rootPath: resolvedRoot,
    subpath: normalizedSubpath,
    isGitRepo,
    entries,
  };
}
