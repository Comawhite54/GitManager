import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { isSubpathSafe, loadCredentials } from './config.js';

const execFileAsync = promisify(execFile);

export function sanitizeSecrets(text, secrets = []) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (secret && typeof secret === 'string' && secret.length >= 4) {
      out = out.split(secret).join('***');
    }
  }
  return out;
}

export async function runGit(repoPath, args, { useAuth = false, timeoutMs = 30000, credsOverride = null } = {}) {
  const baseArgs = ['-C', repoPath, '-c', 'core.quotepath=false'];
  const secrets = [];

  if (useAuth) {
    const creds = credsOverride || loadCredentials();
    if (creds.githubToken) {
      const user = creds.githubUsername || 'x-access-token';
      const b64 = Buffer.from(`${user}:${creds.githubToken}`, 'utf8').toString('base64');
      secrets.push(creds.githubToken, b64);
      baseArgs.push('-c', `http.https://github.com/.extraheader=Authorization: Basic ${b64}`);
    }
  }

  const fullArgs = [...baseArgs, ...args];

  try {
    const { stdout, stderr } = await execFileAsync('git', fullArgs, {
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024,
      timeout: timeoutMs,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
      },
    });
    return {
      stdout: sanitizeSecrets(stdout, secrets),
      stderr: sanitizeSecrets(stderr, secrets),
    };
  } catch (err) {
    const cleanMsg = sanitizeSecrets(err.stderr || err.stdout || err.message || 'Git command failed', secrets);
    const wrapped = new Error(cleanMsg.trim() || 'Git command failed');
    wrapped.code = err.code;
    wrapped.stdout = sanitizeSecrets(err.stdout || '', secrets);
    wrapped.stderr = sanitizeSecrets(err.stderr || '', secrets);
    throw wrapped;
  }
}

async function resolveFetchHeadMtime(repoPath) {
  try {
    const gitEntry = path.join(repoPath, '.git');
    const stat = await fs.stat(gitEntry);
    let gitDir = gitEntry;
    if (stat.isFile()) {
      const content = await fs.readFile(gitEntry, 'utf8');
      const match = content.match(/^gitdir:\s*(.+)$/im);
      if (match) {
        gitDir = path.resolve(repoPath, match[1].trim());
      }
    }
    const fetchHeadPath = path.join(gitDir, 'FETCH_HEAD');
    const fhStat = await fs.stat(fetchHeadPath);
    return fhStat.mtime.toISOString();
  } catch {
    return null;
  }
}

function classifyPorcelainV2Entry(xy) {
  const indexStatus = xy[0] || '.';
  const worktreeStatus = xy[1] || '.';
  const isStaged = indexStatus !== '.' && indexStatus !== '?';
  const isDeleted = indexStatus === 'D' || worktreeStatus === 'D';
  let category = 'modified';
  if (isDeleted && !isStaged) {
    category = 'deleted';
  } else if (worktreeStatus !== '.') {
    category = 'modified';
  } else if (isStaged) {
    category = isDeleted ? 'deleted' : 'staged';
  }
  return {
    stagedStatus: indexStatus === '.' ? '' : indexStatus,
    worktreeStatus: worktreeStatus === '.' ? '' : worktreeStatus,
    isStaged,
    isUnstaged: worktreeStatus !== '.',
    category,
  };
}

export function parseStatusPorcelainV2(stdout) {
  const lines = stdout.split(/\r?\n/);
  let branch = 'HEAD';
  let upstream = null;
  let ahead = 0;
  let behind = 0;
  let isDetached = false;

  const files = [];
  const counts = {
    staged: 0,
    modified: 0,
    untracked: 0,
    deleted: 0,
    conflicted: 0,
  };

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('# branch.head ')) {
      const val = line.slice('# branch.head '.length).trim();
      branch = val === '(detached)' ? 'DETACHED' : val;
      isDetached = val === '(detached)';
    } else if (line.startsWith('# branch.upstream ')) {
      upstream = line.slice('# branch.upstream '.length).trim();
    } else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+)\s+-(\d+)/);
      if (m) {
        ahead = Number(m[1]);
        behind = Number(m[2]);
      }
    } else if (line.startsWith('1 ')) {
      const parts = line.split(' ');
      const xy = parts[1] || '..';
      const filePath = parts.slice(8).join(' ');
      const info = classifyPorcelainV2Entry(xy);
      if (info.isStaged) counts.staged += 1;
      if (info.worktreeStatus === 'D' || info.stagedStatus === 'D') {
        counts.deleted += 1;
      } else if (info.worktreeStatus !== '.') {
        counts.modified += 1;
      }
      files.push({
        path: filePath,
        ...info,
        isUntracked: false,
        isConflicted: false,
      });
    } else if (line.startsWith('2 ')) {
      const parts = line.split('\t');
      const header = parts[0].split(' ');
      const xy = header[1] || '..';
      const newPath = header.slice(9).join(' ');
      const oldPath = parts[1] || '';
      const info = classifyPorcelainV2Entry(xy);
      if (info.isStaged) counts.staged += 1;
      if (info.worktreeStatus !== '.') counts.modified += 1;
      files.push({
        path: newPath,
        oldPath,
        ...info,
        isUntracked: false,
        isConflicted: false,
      });
    } else if (line.startsWith('u ')) {
      const parts = line.split(' ');
      const filePath = parts.slice(10).join(' ');
      counts.conflicted += 1;
      files.push({
        path: filePath,
        stagedStatus: 'U',
        worktreeStatus: 'U',
        isStaged: false,
        isUnstaged: true,
        isUntracked: false,
        isConflicted: true,
        category: 'conflicted',
      });
    } else if (line.startsWith('? ')) {
      const filePath = line.slice(2);
      counts.untracked += 1;
      files.push({
        path: filePath,
        stagedStatus: '',
        worktreeStatus: '?',
        isStaged: false,
        isUnstaged: true,
        isUntracked: true,
        isConflicted: false,
        category: 'untracked',
      });
    }
  }

  return {
    branch,
    upstream,
    ahead,
    behind,
    isDetached,
    counts,
    files,
  };
}

export async function getRepoStatus(repoPath, syncHistoryEntry = null) {
  const name = path.basename(repoPath);

  const [statusRes, logRes, remoteRes, fetchHeadAt] = await Promise.all([
    runGit(repoPath, ['status', '--porcelain=v2', '--branch']),
    runGit(repoPath, ['log', '-1', '--format=%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%s']).catch(() => ({ stdout: '' })),
    runGit(repoPath, ['remote', 'get-url', 'origin']).catch(async () => {
      try {
        const { stdout } = await runGit(repoPath, ['remote']);
        const first = stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
        if (!first) return { stdout: '' };
        return await runGit(repoPath, ['remote', 'get-url', first]);
      } catch {
        return { stdout: '' };
      }
    }),
    resolveFetchHeadMtime(repoPath),
  ]);

  const parsed = parseStatusPorcelainV2(statusRes.stdout);

  let lastCommit = null;
  const logLine = logRes.stdout.trim();
  if (logLine) {
    const [hash, shortHash, author, email, date, message] = logLine.split('\x1f');
    lastCommit = { hash, shortHash, author, email, date, message };
  }

  const remoteUrl = remoteRes.stdout.trim() || null;
  const { counts } = parsed;
  const hasTrackedChanges = (counts.staged + counts.modified + counts.deleted + counts.conflicted) > 0;
  const hasUntracked = counts.untracked > 0;
  const isDirty = hasTrackedChanges || hasUntracked;
  const hasUpstream = Boolean(parsed.upstream);
  const isTrackedEqual = !hasTrackedChanges && hasUpstream && parsed.ahead === 0 && parsed.behind === 0;
  const isEqual = isTrackedEqual && !hasUntracked;
  const isUntrackedOnly = isTrackedEqual && hasUntracked;
  const statusLabel = isEqual ? 'equal' : isUntrackedOnly ? 'untracked_only' : 'not_equal';

  const reasons = [];
  if (counts.conflicted > 0) reasons.push('conflict');
  if (hasTrackedChanges) reasons.push('modified');
  if (hasUntracked) reasons.push('untracked');
  if (!hasUpstream) {
    reasons.push('no_remote');
  } else if (parsed.ahead > 0 && parsed.behind > 0) {
    reasons.push('diverged');
  } else if (parsed.ahead > 0) {
    reasons.push('ahead');
  } else if (parsed.behind > 0) {
    reasons.push('behind');
  }

  let lastFetchAt = fetchHeadAt;
  if (
    syncHistoryEntry?.at &&
    ['fetch', 'pull', 'sync', 'clone'].includes(syncHistoryEntry.action)
  ) {
    if (!lastFetchAt || new Date(syncHistoryEntry.at).getTime() > new Date(lastFetchAt).getTime()) {
      lastFetchAt = syncHistoryEntry.at;
    }
  }

  let lastSyncAt = lastFetchAt;
  if (syncHistoryEntry?.at) {
    if (!lastSyncAt || new Date(syncHistoryEntry.at).getTime() > new Date(lastSyncAt).getTime()) {
      lastSyncAt = syncHistoryEntry.at;
    }
  }

  return {
    name,
    path: path.resolve(repoPath),
    branch: parsed.branch,
    upstream: parsed.upstream,
    remoteUrl,
    isDetached: parsed.isDetached,
    ahead: parsed.ahead,
    behind: parsed.behind,
    isDirty,
    hasTrackedChanges,
    hasUpstream,
    isTrackedEqual,
    isEqual,
    isUntrackedOnly,
    statusLabel,
    reasons,
    counts,
    files: parsed.files,
    lastCommit,
    lastSyncAt,
    lastFetchAt,
    remoteVerified: Boolean(lastFetchAt),
    lastSyncAction: syncHistoryEntry?.action || null,
  };
}

export async function fetchRepo(repoPath) {
  const res = await runGit(repoPath, ['fetch', '--prune'], { useAuth: true, timeoutMs: 60000 });
  return { ok: true, output: (res.stdout + '\n' + res.stderr).trim() || 'Fetch completed.' };
}

export async function pullRepo(repoPath) {
  const res = await runGit(repoPath, ['pull'], { useAuth: true, timeoutMs: 60000 });
  return { ok: true, output: (res.stdout + '\n' + res.stderr).trim() || 'Already up to date.' };
}

export async function pushRepo(repoPath) {
  const status = await getRepoStatus(repoPath);
  const args = status.hasUpstream ? ['push'] : ['push', '-u', 'origin', 'HEAD'];
  const res = await runGit(repoPath, args, { useAuth: true, timeoutMs: 60000 });
  return { ok: true, output: (res.stdout + '\n' + res.stderr).trim() || 'Push completed.' };
}

export async function syncRepo(repoPath) {
  const status = await getRepoStatus(repoPath);
  if (status.hasTrackedChanges) {
    throw new Error('Working tree has uncommitted changes. Please commit or discard them before running Sync.');
  }
  if (!status.hasUpstream) {
    if (!status.remoteUrl) {
      throw new Error('No remote configured. Use Publish to GitHub to connect a remote first.');
    }
    const pushRes = await runGit(repoPath, ['push', '-u', 'origin', 'HEAD'], { useAuth: true, timeoutMs: 60000 });
    return {
      ok: true,
      output: (pushRes.stdout + '\n' + pushRes.stderr).trim() || 'Initial push completed and upstream tracking set.',
    };
  }
  const pullRes = await runGit(repoPath, ['pull'], { useAuth: true, timeoutMs: 60000 });
  const refreshed = await getRepoStatus(repoPath);
  const pushArgs = refreshed.hasUpstream ? ['push'] : ['push', '-u', 'origin', 'HEAD'];
  const pushRes = await runGit(repoPath, pushArgs, { useAuth: true, timeoutMs: 60000 });
  const combined = [pullRes.stdout, pullRes.stderr, pushRes.stdout, pushRes.stderr]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');
  return { ok: true, output: combined || 'Sync completed.' };
}

export async function stageFiles(repoPath, files) {
  if (!Array.isArray(files) || files.length === 0) {
    await runGit(repoPath, ['add', '-A']);
    return { ok: true };
  }
  await runGit(repoPath, ['add', '--', ...files]);
  return { ok: true };
}

export async function unstageFiles(repoPath, files) {
  if (!Array.isArray(files) || files.length === 0) {
    await runGit(repoPath, ['reset', 'HEAD', '--']).catch(async () => {
      // Handle repo with no commits yet
      await runGit(repoPath, ['rm', '--cached', '-r', '.']);
    });
    return { ok: true };
  }
  try {
    await runGit(repoPath, ['reset', 'HEAD', '--', ...files]);
  } catch {
    await runGit(repoPath, ['rm', '--cached', '--', ...files]);
  }
  return { ok: true };
}

export async function commitRepo(repoPath, message) {
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    throw new Error('Commit message cannot be empty.');
  }
  const res = await runGit(repoPath, ['commit', '-m', trimmed]);
  return { ok: true, output: (res.stdout + '\n' + res.stderr).trim() };
}

export async function getFileDiff(repoPath, filePath, staged = false) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('File path is required.');
  }
  const fullPath = path.resolve(repoPath, filePath);
  if (!isSubpathSafe(repoPath, fullPath)) {
    throw new Error('Invalid file path outside repository.');
  }

  const args = staged ? ['diff', '--cached', '--', filePath] : ['diff', '--', filePath];
  const diffRes = await runGit(repoPath, args);
  if (diffRes.stdout.trim()) {
    return { file: filePath, staged, isUntracked: false, isBinary: false, diff: diffRes.stdout };
  }

  // If no tracked diff, check if file is untracked and preview content as added lines
  if (!staged) {
    try {
      const untrackedCheck = await runGit(repoPath, ['ls-files', '--others', '--exclude-standard', '--', filePath]);
      if (untrackedCheck.stdout.trim()) {
        const stat = await fs.stat(fullPath);
        if (stat.isDirectory()) {
          return { file: filePath, staged, isUntracked: true, isBinary: false, diff: '@@ Untracked directory @@' };
        }
        const MAX_PREVIEW_BYTES = 200 * 1024;
        const buf = await fs.readFile(fullPath);
        const slice = buf.length > MAX_PREVIEW_BYTES ? buf.subarray(0, MAX_PREVIEW_BYTES) : buf;
        if (slice.includes(0)) {
          return { file: filePath, staged, isUntracked: true, isBinary: true, diff: 'Binary file (untracked)' };
        }
        const text = slice.toString('utf8');
        const lines = text.split(/\r?\n/);
        const header = `diff --git a/${filePath} b/${filePath}\nnew file mode 100644\n--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,${lines.length} @@`;
        const body = lines.map((l) => `+${l}`).join('\n');
        const truncatedNote = buf.length > MAX_PREVIEW_BYTES ? '\n... (file preview truncated at 200 KB)' : '';
        return { file: filePath, staged, isUntracked: true, isBinary: false, diff: `${header}\n${body}${truncatedNote}` };
      }
    } catch {
      // Fall through to empty diff
    }
  }

  return { file: filePath, staged, isUntracked: false, isBinary: false, diff: '' };
}

export async function getCommitLog(repoPath, limit = 30) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
  try {
    const { stdout } = await runGit(repoPath, [
      'log',
      '-n',
      String(safeLimit),
      '--format=%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%D%x1e',
    ]);
    return stdout
      .split('\x1e')
      .map((rec) => rec.trim())
      .filter(Boolean)
      .map((rec) => {
        const [hash, shortHash, author, email, date, message, refs] = rec.split('\x1f');
        return {
          hash,
          shortHash,
          author,
          email,
          date,
          message,
          refs: refs ? refs.split(',').map((r) => r.trim()).filter(Boolean) : [],
        };
      });
  } catch {
    return [];
  }
}

export async function initRepo(folderPath) {
  const res = await runGit(folderPath, ['init']);
  return { ok: true, output: (res.stdout + '\n' + res.stderr).trim() || 'Initialized empty Git repository.' };
}

export function normalizeCloneUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  // Shorthand owner/repo -> GitHub HTTPS URL
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    return `https://github.com/${trimmed}.git`;
  }
  return trimmed;
}

export function deriveFolderNameFromUrl(repoUrl) {
  const clean = String(repoUrl || '').trim().replace(/[\\/]+$/, '');
  if (!clean) return '';
  // Split on / or : (handles SSH git@github.com:user/repo.git too)
  const parts = clean.split(/[/:\\]/).filter(Boolean);
  let last = parts[parts.length - 1] || '';
  if (last.toLowerCase().endsWith('.git')) {
    last = last.slice(0, -4);
  }
  return last.replace(/[<>:"/\\|?*]/g, '').trim();
}

export async function cloneRepo(targetParentDir, rawRepoUrl, customFolderName = '', { credsOverride = null } = {}) {
  const normalizedUrl = normalizeCloneUrl(rawRepoUrl);
  if (!normalizedUrl) {
    throw new Error('Repository URL or GitHub owner/repo is required.');
  }

  const folderName = String(customFolderName || '').trim() || deriveFolderNameFromUrl(normalizedUrl);
  if (!folderName) {
    throw new Error('Could not determine local folder name from the repository URL.');
  }
  if (/[/\\]/.test(folderName) || folderName === '.' || folderName === '..' || folderName.includes('..')) {
    throw new Error('Folder name must be a single valid name without path separators.');
  }
  if (/[<>:"|?*]/.test(folderName)) {
    throw new Error('Folder name contains invalid characters.');
  }

  const resolvedParent = path.resolve(targetParentDir);
  const destPath = path.resolve(resolvedParent, folderName);
  if (!isSubpathSafe(resolvedParent, destPath) || destPath === resolvedParent) {
    throw new Error('Target folder path is invalid.');
  }

  // Ensure target parent exists
  await fs.mkdir(resolvedParent, { recursive: true });

  // Ensure destination folder does not already exist
  let exists = false;
  try {
    await fs.access(destPath);
    exists = true;
  } catch {
    exists = false;
  }
  if (exists) {
    throw new Error(`Folder "${folderName}" already exists in ${resolvedParent}`);
  }

  const authArgs = [];
  const secrets = [];
  const creds = credsOverride || loadCredentials();
  if (creds.githubToken) {
    const user = creds.githubUsername || 'x-access-token';
    const b64 = Buffer.from(`${user}:${creds.githubToken}`, 'utf8').toString('base64');
    secrets.push(creds.githubToken, b64);
    authArgs.push('-c', `http.https://github.com/.extraheader=Authorization: Basic ${b64}`);
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      'git',
      [...authArgs, 'clone', normalizedUrl, destPath],
      {
        windowsHide: true,
        maxBuffer: 20 * 1024 * 1024,
        timeout: 120000,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
        },
      }
    );
    return {
      ok: true,
      path: destPath,
      name: folderName,
      url: normalizedUrl,
      output: sanitizeSecrets((stdout + '\n' + stderr).trim(), secrets) || `Cloned into ${destPath}`,
    };
  } catch (err) {
    const cleanMsg = sanitizeSecrets(err.stderr || err.stdout || err.message || 'git clone failed', secrets);
    throw new Error(cleanMsg.trim() || 'git clone failed');
  }
}

export async function listGithubRepos(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'No GitHub token provided.' };
  }
  try {
    const response = await fetch(
      'https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member',
      {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'GitManager-Local',
        },
      }
    );
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        error: response.status === 401
          ? 'Invalid or expired GitHub token (401 Unauthorized).'
          : `GitHub API returned ${response.status}: ${sanitizeSecrets(errText.slice(0, 200), [cleanToken])}`,
      };
    }
    const items = await response.json();
    const repos = (Array.isArray(items) ? items : []).map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      cloneUrl: r.clone_url,
      htmlUrl: r.html_url,
      private: Boolean(r.private),
      description: r.description || '',
      defaultBranch: r.default_branch || 'main',
      updatedAt: r.updated_at || null,
      owner: r.owner?.login || '',
    }));
    return { ok: true, repos };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeSecrets(err.message || 'Network error while contacting GitHub API.', [cleanToken]),
    };
  }
}

export async function createGithubRepo(token, { name, description = '', isPrivate = true } = {}) {
  const cleanToken = String(token || '').trim();
  const cleanName = String(name || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'No GitHub token provided.' };
  }
  if (!cleanName) {
    return { ok: false, error: 'Repository name is required.' };
  }
  try {
    const response = await fetch('https://api.github.com/user/repos', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'GitManager-Local',
      },
      body: JSON.stringify({
        name: cleanName,
        description: String(description || '').trim(),
        private: Boolean(isPrivate),
      }),
    });
    if (!response.ok) {
      const errJson = await response.json().catch(() => null);
      const apiMsg = errJson?.errors?.[0]?.message || errJson?.message || '';
      return {
        ok: false,
        status: response.status,
        error: sanitizeSecrets(
          apiMsg
            ? `GitHub API (${response.status}): ${apiMsg}`
            : `GitHub API returned ${response.status}`,
          [cleanToken]
        ),
      };
    }
    const data = await response.json();
    return {
      ok: true,
      name: data.name,
      fullName: data.full_name,
      cloneUrl: data.clone_url,
      htmlUrl: data.html_url,
      private: Boolean(data.private),
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeSecrets(err.message || 'Network error while creating GitHub repository.', [cleanToken]),
    };
  }
}

export async function setRemoteOrigin(repoPath, rawRemoteUrl) {
  const normalized = normalizeCloneUrl(rawRemoteUrl);
  if (!normalized) {
    throw new Error('Remote URL is required.');
  }
  let hasOrigin = false;
  try {
    await runGit(repoPath, ['remote', 'get-url', 'origin']);
    hasOrigin = true;
  } catch {
    hasOrigin = false;
  }
  if (hasOrigin) {
    await runGit(repoPath, ['remote', 'set-url', 'origin', normalized]);
  } else {
    await runGit(repoPath, ['remote', 'add', 'origin', normalized]);
  }
  return { ok: true, remoteUrl: normalized };
}

export async function getGlobalGitIdentity() {
  const readKey = async (key) => {
    try {
      const { stdout } = await execFileAsync('git', ['config', '--global', '--get', key], {
        windowsHide: true,
        timeout: 10000,
      });
      return stdout.trim();
    } catch {
      return '';
    }
  };
  const [name, email] = await Promise.all([readKey('user.name'), readKey('user.email')]);
  return { name, email };
}

export async function setGlobalGitIdentity({ name, email }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim();
  if (!cleanName || !cleanEmail) {
    throw new Error('Both Git author name and email are required.');
  }
  await execFileAsync('git', ['config', '--global', 'user.name', cleanName], {
    windowsHide: true,
    timeout: 10000,
  });
  await execFileAsync('git', ['config', '--global', 'user.email', cleanEmail], {
    windowsHide: true,
    timeout: 10000,
  });
  return { ok: true, name: cleanName, email: cleanEmail };
}

export async function addToGitignore(repoPath, relativePath, isDirectory = false) {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new Error('Target path is required.');
  }
  const fullPath = path.resolve(repoPath, relativePath);
  if (!isSubpathSafe(repoPath, fullPath) || fullPath === path.resolve(repoPath)) {
    throw new Error('Invalid target path outside repository.');
  }

  const rawPosix = relativePath.replace(/\\/g, '/');
  const endsWithSlash = rawPosix.endsWith('/');
  const cleanPosix = rawPosix.replace(/^\/+|\/+$/g, '');
  if (!cleanPosix) {
    throw new Error('Target path cannot be empty.');
  }
  const pattern = isDirectory || endsWithSlash ? `${cleanPosix}/` : cleanPosix;

  const gitignorePath = path.join(repoPath, '.gitignore');
  let content = '';
  try {
    content = await fs.readFile(gitignorePath, 'utf8');
  } catch {
    content = '';
  }

  const existingLines = content.split(/\r?\n/).map((line) => line.trim());
  const alreadyPresent = existingLines.includes(pattern) || existingLines.includes(`/${pattern}`);
  if (alreadyPresent) {
    return { ok: true, pattern, added: false };
  }

  const needsLeadingNewline = content.length > 0 && !content.endsWith('\n');
  const nextContent = `${content}${needsLeadingNewline ? '\n' : ''}${pattern}\n`;
  await fs.writeFile(gitignorePath, nextContent, 'utf8');
  return { ok: true, pattern, added: true };
}

export async function testGithubCredentials(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'No token provided.' };
  }
  try {
    const response = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${cleanToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'GitManager-Local',
      },
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        error: response.status === 401
          ? 'Invalid or expired GitHub token (401 Unauthorized).'
          : `GitHub API returned ${response.status}: ${sanitizeSecrets(errText.slice(0, 200), [cleanToken])}`,
      };
    }
    const data = await response.json();
    const scopesHeader = response.headers.get('x-oauth-scopes') || '';
    const scopes = scopesHeader.split(',').map((s) => s.trim()).filter(Boolean);
    return {
      ok: true,
      login: data.login,
      name: data.name || data.login,
      avatarUrl: data.avatar_url || null,
      scopes,
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeSecrets(err.message || 'Network error while contacting GitHub API.', [cleanToken]),
    };
  }
}
