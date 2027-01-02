import fs from 'node:fs/promises';
import path from 'node:path';
import { getSyncEntry } from './config.js';
import { getRepoStatus } from './gitService.js';

async function hasGitMarker(dirPath) {
  try {
    await fs.access(path.join(dirPath, '.git'));
    return true;
  } catch {
    return false;
  }
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (nextIdx < items.length) {
      const current = nextIdx++;
      results[current] = await worker(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

export async function scanRoots(config) {
  const roots = Array.isArray(config?.roots) ? config.roots : [];
  const maxDepth = Number.isInteger(config?.maxDepth) ? config.maxDepth : 4;
  const ignoreSet = new Set((config?.ignoreDirs || []).map((d) => d.toLowerCase()));

  const tree = [];
  const repoNodes = [];
  const outOfGitFolders = [];
  const missingRoots = [];

  async function walk(dirPath, depth, rootPath, insideRepo = false) {
    const name = path.basename(dirPath) || dirPath;
    const relativePath = path.relative(rootPath, dirPath) || '.';

    if (await hasGitMarker(dirPath)) {
      const nestedChildren = [];
      if (depth < maxDepth) {
        let entries = [];
        try {
          entries = await fs.readdir(dirPath, { withFileTypes: true });
        } catch {
          entries = [];
        }
        const childDirs = entries
          .filter((entry) => entry.isDirectory() && !ignoreSet.has(entry.name.toLowerCase()))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

        for (const entry of childDirs) {
          const childPath = path.join(dirPath, entry.name);
          const childNode = await walk(childPath, depth + 1, rootPath, true);
          if (childNode) nestedChildren.push(childNode);
        }
      }

      const node = {
        type: 'repo',
        name,
        path: path.resolve(dirPath),
        rootPath: path.resolve(rootPath),
        relativePath: relativePath === '.' ? name : relativePath,
        children: nestedChildren,
      };
      repoNodes.push(node);
      return node;
    }

    if (depth >= maxDepth) {
      if (insideRepo) return null;
      const folderNode = {
        type: 'out_of_git',
        name,
        path: path.resolve(dirPath),
        rootPath: path.resolve(rootPath),
        relativePath: relativePath === '.' ? name : relativePath,
        children: [],
      };
      outOfGitFolders.push({
        name: folderNode.name,
        path: folderNode.path,
        rootPath: folderNode.rootPath,
        relativePath: folderNode.relativePath,
      });
      return folderNode;
    }

    let entries = [];
    try {
      entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch {
      return null;
    }

    const childDirs = entries
      .filter((entry) => entry.isDirectory() && !ignoreSet.has(entry.name.toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const childNodes = [];
    for (const entry of childDirs) {
      const childPath = path.join(dirPath, entry.name);
      const childNode = await walk(childPath, depth + 1, rootPath, insideRepo);
      if (childNode) childNodes.push(childNode);
    }

    const hasRepoDescendant = childNodes.some((n) => n.type === 'repo' || n.type === 'group');

    if (hasRepoDescendant) {
      return {
        type: 'group',
        name,
        path: path.resolve(dirPath),
        rootPath: path.resolve(rootPath),
        relativePath: relativePath === '.' ? name : relativePath,
        children: childNodes,
      };
    }

    // Inside a parent git repo, only surface folders that contain nested git repos
    if (insideRepo) return null;

    // No git repos inside -> treat this folder itself as an out-of-git folder
    // and remove any deeper leaf placeholders from the flat list if depth > 0
    if (depth > 0) {
      const prefix = path.resolve(dirPath) + path.sep;
      for (let i = outOfGitFolders.length - 1; i >= 0; i--) {
        if (outOfGitFolders[i].path.startsWith(prefix)) {
          outOfGitFolders.splice(i, 1);
        }
      }
      const folderNode = {
        type: 'out_of_git',
        name,
        path: path.resolve(dirPath),
        rootPath: path.resolve(rootPath),
        relativePath: relativePath === '.' ? name : relativePath,
        children: [],
      };
      outOfGitFolders.push({
        name: folderNode.name,
        path: folderNode.path,
        rootPath: folderNode.rootPath,
        relativePath: folderNode.relativePath,
      });
      return folderNode;
    }

    // Root directory itself with zero repos found
    return {
      type: 'group',
      name,
      path: path.resolve(dirPath),
      rootPath: path.resolve(rootPath),
      relativePath: name,
      children: childNodes,
    };
  }

  for (const rawRoot of roots) {
    const resolvedRoot = path.resolve(rawRoot);
    try {
      const stat = await fs.stat(resolvedRoot);
      if (!stat.isDirectory()) {
        missingRoots.push(rawRoot);
        continue;
      }
    } catch {
      missingRoots.push(rawRoot);
      continue;
    }

    const rootNode = await walk(resolvedRoot, 0, resolvedRoot);
    if (rootNode) {
      tree.push(rootNode);
    }
  }

  // Fetch status for all repos with bounded concurrency
  const repos = await runWithConcurrency(repoNodes, 8, async (node) => {
    try {
      const status = await getRepoStatus(node.path, getSyncEntry(config, node.path));
      const enriched = {
        ...status,
        rootPath: node.rootPath,
        relativePath: node.relativePath,
      };
      node.status = enriched;
      return enriched;
    } catch (err) {
      const fallback = {
        name: node.name,
        path: node.path,
        rootPath: node.rootPath,
        relativePath: node.relativePath,
        branch: 'ERROR',
        upstream: null,
        remoteUrl: null,
        ahead: 0,
        behind: 0,
        isDirty: false,
        hasTrackedChanges: false,
        hasUpstream: false,
        isTrackedEqual: false,
        isEqual: false,
        isUntrackedOnly: false,
        statusLabel: 'not_equal',
        reasons: ['error'],
        error: err.message,
        counts: { staged: 0, modified: 0, untracked: 0, deleted: 0, conflicted: 0 },
        files: [],
        lastCommit: null,
        lastSyncAt: null,
      };
      node.status = fallback;
      return fallback;
    }
  });

  // Sort repos alphabetically by name
  repos.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  outOfGitFolders.sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { sensitivity: 'base' }));

  const summary = {
    totalRepos: repos.length,
    equalCount: repos.filter((r) => r.isEqual).length,
    untrackedOnlyCount: repos.filter((r) => r.isUntrackedOnly).length,
    notEqualCount: repos.filter((r) => !r.isEqual && !r.isUntrackedOnly).length,
    dirtyCount: repos.filter((r) => r.isDirty).length,
    outOfGitCount: outOfGitFolders.length,
  };

  return {
    tree,
    repos,
    outOfGitFolders,
    summary,
    missingRoots,
    scannedAt: new Date().toISOString(),
  };
}
