async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    const text = await res.text();
    data = { message: text };
  }
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getConfig: () => request('/api/config'),
  saveConfig: (config) => request('/api/config', { method: 'PUT', body: JSON.stringify(config) }),

  getCredentials: () => request('/api/credentials'),
  saveCredentials: (payload) => request('/api/credentials', { method: 'PUT', body: JSON.stringify(payload) }),
  clearCredentials: () => request('/api/credentials', { method: 'DELETE' }),
  testCredentials: (githubToken) =>
    request('/api/credentials/test', {
      method: 'POST',
      body: JSON.stringify(githubToken ? { githubToken } : {}),
    }),

  scan: () => request('/api/scan'),
  getRepoStatus: (repoPath) => request(`/api/repo/status?path=${encodeURIComponent(repoPath)}`),
  getFiles: (rootPath, subpath = '', isGitRepo = true) =>
    request(
      `/api/files?path=${encodeURIComponent(rootPath)}&subpath=${encodeURIComponent(subpath)}&isGitRepo=${isGitRepo}`
    ),
  getDiff: (repoPath, file, staged = false) =>
    request(
      `/api/repo/diff?path=${encodeURIComponent(repoPath)}&file=${encodeURIComponent(file)}&staged=${staged}`
    ),
  getLog: (repoPath, limit = 40) =>
    request(`/api/repo/log?path=${encodeURIComponent(repoPath)}&limit=${limit}`),

  stage: (repoPath, files) => request('/api/repo/stage', { method: 'POST', body: JSON.stringify({ path: repoPath, files }) }),
  unstage: (repoPath, files) => request('/api/repo/unstage', { method: 'POST', body: JSON.stringify({ path: repoPath, files }) }),
  ignoreItem: (repoPath, target, isDirectory = false) =>
    request('/api/repo/ignore', {
      method: 'POST',
      body: JSON.stringify({ path: repoPath, target, isDirectory }),
    }),
  commit: (repoPath, message) => request('/api/repo/commit', { method: 'POST', body: JSON.stringify({ path: repoPath, message }) }),

  fetchRepo: (repoPath) => request('/api/repo/fetch', { method: 'POST', body: JSON.stringify({ path: repoPath }) }),
  pullRepo: (repoPath) => request('/api/repo/pull', { method: 'POST', body: JSON.stringify({ path: repoPath }) }),
  pushRepo: (repoPath) => request('/api/repo/push', { method: 'POST', body: JSON.stringify({ path: repoPath }) }),
  syncRepo: (repoPath) => request('/api/repo/sync', { method: 'POST', body: JSON.stringify({ path: repoPath }) }),
  fetchAll: () => request('/api/repo/fetch-all', { method: 'POST' }),

  initRepo: (folderPath) => request('/api/repo/init', { method: 'POST', body: JSON.stringify({ path: folderPath }) }),
  listGithubRepos: () => request('/api/github/repos'),
  cloneRepo: ({ targetDir, repoUrl, folderName }) =>
    request('/api/repo/clone', {
      method: 'POST',
      body: JSON.stringify({ targetDir, repoUrl, folderName }),
    }),
  publishRepo: (payload) =>
    request('/api/repo/publish', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLogs: (level = 'all', limit = 300) =>
    request(`/api/logs?level=${encodeURIComponent(level)}&limit=${encodeURIComponent(limit)}`),
  clearLogs: () => request('/api/logs', { method: 'DELETE' }),
  getGitIdentity: () => request('/api/git-identity'),
  saveGitIdentity: (payload) =>
    request('/api/git-identity', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  openExplorer: (folderPath, select = false) =>
    request('/api/open-explorer', {
      method: 'POST',
      body: JSON.stringify({ path: folderPath, select }),
    }),
};
