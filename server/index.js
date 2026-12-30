import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import {
  ROOT_DIR,
  clearCredentials,
  getPublicCredentialsInfo,
  getSyncEntry,
  isPathAllowed,
  loadConfig,
  loadCredentials,
  recordSync,
  saveConfig,
  saveCredentials,
} from './config.js';
import { listDirectory } from './fileExplorer.js';
import {
  addToGitignore,
  cloneRepo,
  commitRepo,
  createGithubRepo,
  fetchRepo,
  getCommitLog,
  getFileDiff,
  getGlobalGitIdentity,
  getRepoStatus,
  initRepo,
  listGithubRepos,
  pullRepo,
  pushRepo,
  setGlobalGitIdentity,
  setRemoteOrigin,
  stageFiles,
  syncRepo,
  testGithubCredentials,
  unstageFiles,
} from './gitService.js';
import { RETENTION_DAYS, appendLog, clearLogs, pruneOldLogs, readLogs } from './logger.js';
import { scanRoots } from './scanner.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

function requireAllowedPath(req, res, candidatePath) {
  const cfg = loadConfig();
  if (!candidatePath || typeof candidatePath !== 'string') {
    res.status(400).json({ error: 'Missing required "path" parameter.' });
    return null;
  }
  if (!isPathAllowed(candidatePath, cfg)) {
    res.status(403).json({ error: 'Access denied: path is outside configured root folders.' });
    return null;
  }
  return { cfg, resolvedPath: path.resolve(candidatePath) };
}

// --- Config ---

app.get('/api/config', (_req, res) => {
  const cfg = loadConfig();
  res.json({
    roots: cfg.roots,
    port: cfg.port,
    maxDepth: cfg.maxDepth,
    ignoreDirs: cfg.ignoreDirs,
  });
});

app.put('/api/config', (req, res) => {
  const current = loadConfig();
  const next = saveConfig({
    ...current,
    roots: Array.isArray(req.body?.roots) ? req.body.roots : current.roots,
    maxDepth: req.body?.maxDepth ?? current.maxDepth,
    ignoreDirs: Array.isArray(req.body?.ignoreDirs) ? req.body.ignoreDirs : current.ignoreDirs,
  });
  res.json({
    roots: next.roots,
    port: next.port,
    maxDepth: next.maxDepth,
    ignoreDirs: next.ignoreDirs,
  });
});

// --- GitHub Credentials / API Key ---

app.get('/api/credentials', (_req, res) => {
  res.json(getPublicCredentialsInfo());
});

app.put('/api/credentials', (req, res) => {
  const info = saveCredentials({
    githubUsername: req.body?.githubUsername,
    githubToken: req.body?.githubToken,
  });
  res.json(info);
});

app.delete('/api/credentials', (_req, res) => {
  const info = clearCredentials();
  res.json(info);
});

app.post('/api/credentials/test', async (req, res) => {
  const provided = typeof req.body?.githubToken === 'string' ? req.body.githubToken.trim() : '';
  const token = provided || loadCredentials().githubToken;
  const result = await testGithubCredentials(token);
  res.status(result.ok ? 200 : 400).json(result);
});

app.get('/api/github/repos', async (_req, res) => {
  const token = loadCredentials().githubToken;
  if (!token) {
    res.status(400).json({ error: 'No GitHub token saved. Add one in Settings → GitHub Credentials.' });
    return;
  }
  const result = await listGithubRepos(token);
  res.status(result.ok ? 200 : 400).json(result);
});

// --- Activity & Error Logs (30-day retention) ---

app.get('/api/logs', (req, res) => {
  const limit = Number(req.query.limit) || 300;
  const level = typeof req.query.level === 'string' ? req.query.level : 'all';
  const logs = readLogs({ limit, level });
  res.json({ logs, retentionDays: RETENTION_DAYS });
});

app.delete('/api/logs', (_req, res) => {
  clearLogs();
  res.json({ ok: true });
});

// --- Global Git Commit Identity ---

app.get('/api/git-identity', async (_req, res) => {
  try {
    const identity = await getGlobalGitIdentity();
    res.json(identity);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/git-identity', async (req, res) => {
  try {
    const result = await setGlobalGitIdentity({
      name: req.body?.name,
      email: req.body?.email,
    });
    appendLog({
      level: 'success',
      action: 'git-identity',
      message: `Saved global Git identity: ${result.name} <${result.email}>`,
    });
    res.json(result);
  } catch (err) {
    appendLog({
      level: 'error',
      action: 'git-identity',
      message: 'Failed to save global Git identity',
      detail: err.message,
    });
    res.status(400).json({ error: err.message });
  }
});

// --- Scan & Explorer ---

app.get('/api/scan', async (_req, res) => {
  try {
    const cfg = loadConfig();
    const result = await scanRoots(cfg);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/files', async (req, res) => {
  const check = requireAllowedPath(req, res, req.query.path);
  if (!check) return;
  try {
    const subpath = typeof req.query.subpath === 'string' ? req.query.subpath : '';
    const isGitRepo = req.query.isGitRepo !== 'false';
    const result = await listDirectory(check.resolvedPath, subpath, isGitRepo);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Single Repo Inspection ---

app.get('/api/repo/status', async (req, res) => {
  const check = requireAllowedPath(req, res, req.query.path);
  if (!check) return;
  try {
    const status = await getRepoStatus(check.resolvedPath, getSyncEntry(check.cfg, check.resolvedPath));
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/repo/diff', async (req, res) => {
  const check = requireAllowedPath(req, res, req.query.path);
  if (!check) return;
  try {
    const file = typeof req.query.file === 'string' ? req.query.file : '';
    const staged = req.query.staged === 'true';
    const result = await getFileDiff(check.resolvedPath, file, staged);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/repo/log', async (req, res) => {
  const check = requireAllowedPath(req, res, req.query.path);
  if (!check) return;
  try {
    const limit = Number(req.query.limit) || 30;
    const commits = await getCommitLog(check.resolvedPath, limit);
    res.json({ commits });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Repo Mutations ---

app.post('/api/repo/stage', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    await stageFiles(check.resolvedPath, req.body?.files);
    const status = await getRepoStatus(check.resolvedPath, getSyncEntry(check.cfg, check.resolvedPath));
    appendLog({
      level: 'info',
      action: 'stage',
      repoPath: check.resolvedPath,
      message: Array.isArray(req.body?.files) && req.body.files.length > 0
        ? `Staged ${req.body.files.length} file(s)`
        : 'Staged all changes',
    });
    res.json({ ok: true, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'stage', repoPath: check.resolvedPath, message: 'Stage failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/unstage', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    await unstageFiles(check.resolvedPath, req.body?.files);
    const status = await getRepoStatus(check.resolvedPath, getSyncEntry(check.cfg, check.resolvedPath));
    appendLog({
      level: 'info',
      action: 'unstage',
      repoPath: check.resolvedPath,
      message: Array.isArray(req.body?.files) && req.body.files.length > 0
        ? `Unstaged ${req.body.files.length} file(s)`
        : 'Unstaged all changes',
    });
    res.json({ ok: true, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'unstage', repoPath: check.resolvedPath, message: 'Unstage failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/ignore', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await addToGitignore(check.resolvedPath, req.body?.target, Boolean(req.body?.isDirectory));
    const status = await getRepoStatus(check.resolvedPath, getSyncEntry(check.cfg, check.resolvedPath));
    appendLog({
      level: 'success',
      action: 'gitignore',
      repoPath: check.resolvedPath,
      message: result.added
        ? `Added "${result.pattern}" to .gitignore`
        : `"${result.pattern}" is already in .gitignore`,
    });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'gitignore', repoPath: check.resolvedPath, message: 'Add to .gitignore failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/commit', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await commitRepo(check.resolvedPath, req.body?.message);
    const syncEntry = recordSync(check.resolvedPath, 'commit');
    const status = await getRepoStatus(check.resolvedPath, syncEntry);
    appendLog({
      level: 'success',
      action: 'commit',
      repoPath: check.resolvedPath,
      message: `Committed: ${String(req.body?.message || '').trim()}`,
      detail: result.output || '',
    });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'commit', repoPath: check.resolvedPath, message: 'Commit failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/fetch', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await fetchRepo(check.resolvedPath);
    const syncEntry = recordSync(check.resolvedPath, 'fetch');
    const status = await getRepoStatus(check.resolvedPath, syncEntry);
    appendLog({ level: 'success', action: 'fetch', repoPath: check.resolvedPath, message: 'Fetch completed', detail: result.output || '' });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'fetch', repoPath: check.resolvedPath, message: 'Fetch failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/pull', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await pullRepo(check.resolvedPath);
    const syncEntry = recordSync(check.resolvedPath, 'pull');
    const status = await getRepoStatus(check.resolvedPath, syncEntry);
    appendLog({ level: 'success', action: 'pull', repoPath: check.resolvedPath, message: 'Pull completed', detail: result.output || '' });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'pull', repoPath: check.resolvedPath, message: 'Pull failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/push', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await pushRepo(check.resolvedPath);
    const syncEntry = recordSync(check.resolvedPath, 'push');
    const status = await getRepoStatus(check.resolvedPath, syncEntry);
    appendLog({ level: 'success', action: 'push', repoPath: check.resolvedPath, message: 'Push completed', detail: result.output || '' });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'push', repoPath: check.resolvedPath, message: 'Push failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/sync', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await syncRepo(check.resolvedPath);
    const syncEntry = recordSync(check.resolvedPath, 'sync');
    const status = await getRepoStatus(check.resolvedPath, syncEntry);
    appendLog({ level: 'success', action: 'sync', repoPath: check.resolvedPath, message: 'Sync completed', detail: result.output || '' });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'sync', repoPath: check.resolvedPath, message: 'Sync failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/fetch-all', async (_req, res) => {
  try {
    const cfg = loadConfig();
    const scan = await scanRoots(cfg);
    const results = [];
    for (const repo of scan.repos) {
      if (!repo.remoteUrl) {
        results.push({ path: repo.path, name: repo.name, ok: false, skipped: true, message: 'No remote configured' });
        continue;
      }
      try {
        await fetchRepo(repo.path);
        recordSync(repo.path, 'fetch');
        appendLog({ level: 'success', action: 'fetch-all', repoPath: repo.path, message: 'Fetched (Fetch All)' });
        results.push({ path: repo.path, name: repo.name, ok: true, message: 'Fetched' });
      } catch (err) {
        appendLog({ level: 'error', action: 'fetch-all', repoPath: repo.path, message: 'Fetch failed (Fetch All)', detail: err.message });
        results.push({ path: repo.path, name: repo.name, ok: false, message: err.message });
      }
    }
    const updatedScan = await scanRoots(loadConfig());
    res.json({ ok: true, results, scan: updatedScan });
  } catch (err) {
    appendLog({ level: 'error', action: 'fetch-all', message: 'Fetch All failed', detail: err.message });
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/repo/init', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const result = await initRepo(check.resolvedPath);
    const status = await getRepoStatus(check.resolvedPath, null);
    appendLog({ level: 'success', action: 'init', repoPath: check.resolvedPath, message: 'Initialized Git repository', detail: result.output || '' });
    res.json({ ...result, status });
  } catch (err) {
    appendLog({ level: 'error', action: 'init', repoPath: check.resolvedPath, message: 'git init failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/clone', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.targetDir);
  if (!check) return;
  try {
    const result = await cloneRepo(check.resolvedPath, req.body?.repoUrl, req.body?.folderName);
    recordSync(result.path, 'clone');
    appendLog({
      level: 'success',
      action: 'clone',
      repoPath: result.path,
      repoName: result.name,
      message: `Cloned ${result.url}`,
      detail: result.output || '',
    });
    res.json(result);
  } catch (err) {
    appendLog({
      level: 'error',
      action: 'clone',
      repoPath: check.resolvedPath,
      message: `Clone failed: ${req.body?.repoUrl || ''}`,
      detail: err.message,
    });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/repo/publish', async (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    const mode = req.body?.mode === 'create' ? 'create' : 'connect';
    let remoteUrl = '';
    let htmlUrl = null;

    if (mode === 'create') {
      const token = loadCredentials().githubToken;
      if (!token) {
        const msg = 'No GitHub token saved. Add one in Settings → GitHub Credentials.';
        appendLog({ level: 'error', action: 'publish', repoPath: check.resolvedPath, message: 'Publish failed', detail: msg });
        res.status(400).json({ error: msg });
        return;
      }
      const created = await createGithubRepo(token, {
        name: req.body?.repoName,
        description: req.body?.description,
        isPrivate: req.body?.isPrivate !== false,
      });
      if (!created.ok) {
        appendLog({ level: 'error', action: 'publish', repoPath: check.resolvedPath, message: 'GitHub repo creation failed', detail: created.error });
        res.status(400).json({ error: created.error });
        return;
      }
      remoteUrl = created.cloneUrl;
      htmlUrl = created.htmlUrl;
    } else {
      remoteUrl = req.body?.remoteUrl || '';
    }

    const remoteResult = await setRemoteOrigin(check.resolvedPath, remoteUrl);
    remoteUrl = remoteResult.remoteUrl;

    let pushed = false;
    let pushOutput = '';
    let syncEntry = getSyncEntry(check.cfg, check.resolvedPath);
    const currentStatus = await getRepoStatus(check.resolvedPath, syncEntry);

    if (currentStatus.lastCommit && req.body?.pushNow !== false) {
      const pushRes = await pushRepo(check.resolvedPath);
      pushed = true;
      pushOutput = pushRes.output || '';
      syncEntry = recordSync(check.resolvedPath, 'push');
    }

    const updatedStatus = await getRepoStatus(check.resolvedPath, syncEntry);
    appendLog({
      level: 'success',
      action: 'publish',
      repoPath: check.resolvedPath,
      message: pushed ? `Published and pushed to ${remoteUrl}` : `Connected remote ${remoteUrl}`,
      detail: pushOutput,
    });
    res.json({
      ok: true,
      remoteUrl,
      htmlUrl,
      pushed,
      output: pushOutput,
      status: updatedStatus,
    });
  } catch (err) {
    appendLog({ level: 'error', action: 'publish', repoPath: check.resolvedPath, message: 'Publish failed', detail: err.message });
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/open-explorer', (req, res) => {
  const check = requireAllowedPath(req, res, req.body?.path);
  if (!check) return;
  try {
    if (process.platform === 'win32') {
      const args = req.body?.select === true
        ? [`/select,${check.resolvedPath}`]
        : [check.resolvedPath];
      const child = spawn('explorer.exe', args, { detached: true, stdio: 'ignore' });
      child.unref();
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Static Production UI ---

const clientDist = path.join(ROOT_DIR, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// --- Start Server ---

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  pruneOldLogs();
  const cfg = loadConfig();
  const host = '127.0.0.1';
  app.listen(cfg.port, host, () => {
    console.log(`GitManager server running at http://${host}:${cfg.port}`);
    console.log(`Configured roots: ${cfg.roots.join(', ')}`);
  });
}

export { app };
