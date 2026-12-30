import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderPlus,
  Github,
  KeyRound,
  Link as LinkIcon,
  Loader2,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { formatRelativeTime } from '../utils.js';

function deriveFolderName(rawUrl) {
  const clean = String(rawUrl || '').trim().replace(/[\\/]+$/, '');
  if (!clean) return '';
  const parts = clean.split(/[/:\\]/).filter(Boolean);
  let last = parts[parts.length - 1] || '';
  if (last.toLowerCase().endsWith('.git')) {
    last = last.slice(0, -4);
  }
  return last.replace(/[<>:"/\\|?*]/g, '').trim();
}

function normalizeRemoteKey(url) {
  return String(url || '')
    .trim()
    .toLowerCase()
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
}

export default function CloneModal({
  defaultTargetDir,
  roots,
  existingRepos,
  hasToken,
  githubUsername,
  onClose,
  onCloned,
  onOpenCredentials,
  onNotify,
}) {
  const [mode, setMode] = useState(hasToken ? 'github' : 'url');
  const [targetDir, setTargetDir] = useState(defaultTargetDir || roots?.[0] || '');
  const [repoUrl, setRepoUrl] = useState('');
  const [folderName, setFolderName] = useState('');
  const [folderEdited, setFolderEdited] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [error, setError] = useState('');

  // GitHub repos list state
  const [ghRepos, setGhRepos] = useState([]);
  const [loadingGh, setLoadingGh] = useState(false);
  const [ghError, setGhError] = useState('');
  const [ghSearch, setGhSearch] = useState('');
  const [selectedGhId, setSelectedGhId] = useState(null);

  useEffect(() => {
    if (mode !== 'github' || !hasToken) return;
    let cancelled = false;
    setLoadingGh(true);
    setGhError('');
    api
      .listGithubRepos()
      .then((res) => {
        if (!cancelled) setGhRepos(res.repos || []);
      })
      .catch((err) => {
        if (!cancelled) setGhError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingGh(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, hasToken]);

  const filteredGhRepos = useMemo(() => {
    const q = ghSearch.trim().toLowerCase();
    if (!q) return ghRepos;
    return ghRepos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.fullName.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
    );
  }, [ghRepos, ghSearch]);

  const checkAlreadyInFolder = (ghRepo) => {
    const normTarget = String(targetDir || '').trim().toLowerCase().replace(/[\\/]+$/, '');
    const ghCloneKey = normalizeRemoteKey(ghRepo.cloneUrl);
    return (existingRepos || []).some((local) => {
      const localParent = local.path.slice(0, Math.max(local.path.lastIndexOf('\\'), local.path.lastIndexOf('/'))).toLowerCase();
      const sameParent = normTarget && localParent === normTarget;
      const sameName = local.name.toLowerCase() === ghRepo.name.toLowerCase();
      const sameRemote = local.remoteUrl && normalizeRemoteKey(local.remoteUrl) === ghCloneKey;
      return (sameParent && sameName) || (sameParent && sameRemote);
    });
  };

  const handleSelectGhRepo = (r) => {
    setSelectedGhId(r.id);
    setRepoUrl(r.cloneUrl);
    setFolderName(r.name);
    setFolderEdited(false);
    setError('');
  };

  const handleUrlChange = (val) => {
    setRepoUrl(val);
    setSelectedGhId(null);
    setError('');
    if (!folderEdited) {
      setFolderName(deriveFolderName(val));
    }
  };

  const handleFolderNameChange = (val) => {
    setFolderName(val);
    setFolderEdited(true);
    setError('');
  };

  const handleClone = async () => {
    const cleanTarget = targetDir.trim();
    const cleanUrl = repoUrl.trim();
    const cleanFolder = folderName.trim() || deriveFolderName(cleanUrl);

    if (!cleanTarget) {
      setError('Please specify a target folder.');
      return;
    }
    if (!cleanUrl) {
      setError('Please select a GitHub repository or paste a Git URL.');
      return;
    }
    if (!cleanFolder) {
      setError('Please enter a local folder name.');
      return;
    }

    setCloning(true);
    setError('');
    try {
      const res = await api.cloneRepo({
        targetDir: cleanTarget,
        repoUrl: cleanUrl,
        folderName: cleanFolder,
      });
      onNotify('success', `Imported ${res.name} into ${cleanTarget}`);
      onCloned(res.path);
    } catch (err) {
      setError(err.message);
      onNotify('error', `Import failed: ${err.message}`);
    } finally {
      setCloning(false);
    }
  };

  const cleanUser = (githubUsername || '').trim();
  const githubReposUrl = cleanUser
    ? `https://github.com/${encodeURIComponent(cleanUser)}?tab=repositories`
    : 'https://github.com';

  const trimmedRepoInput = repoUrl.trim();
  const looksLikeBareRepoName =
    Boolean(cleanUser) &&
    Boolean(trimmedRepoInput) &&
    !trimmedRepoInput.includes('/') &&
    !trimmedRepoInput.includes('\\') &&
    !trimmedRepoInput.includes('://') &&
    !trimmedRepoInput.includes('@');
  const suggestedFullUrl = looksLikeBareRepoName
    ? `https://github.com/${cleanUser}/${trimmedRepoInput.replace(/\.git$/i, '')}.git`
    : '';

  const previewPath = targetDir.trim() && (folderName.trim() || deriveFolderName(repoUrl))
    ? `${targetDir.trim().replace(/[\\/]+$/, '')}\\${folderName.trim() || deriveFolderName(repoUrl)}`
    : '';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            <FolderPlus size={18} color="var(--accent)" />
            Import / Clone Repository
          </h2>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="tabs" style={{ padding: '0 18px' }}>
          <button
            className={`tab-btn ${mode === 'github' ? 'active' : ''}`}
            onClick={() => setMode('github')}
          >
            <Github size={14} /> My GitHub Repos
          </button>
          <button
            className={`tab-btn ${mode === 'url' ? 'active' : ''}`}
            onClick={() => setMode('url')}
          >
            <LinkIcon size={14} /> Paste Git URL
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label>Destination Folder (where the new repo folder will be created)</label>
            <div className="input-row">
              <input
                className="input mono"
                type="text"
                value={targetDir}
                onChange={(e) => setTargetDir(e.target.value)}
                placeholder="e.g. D:\Projects\Git\Personal"
              />
              {roots?.length > 1 && (
                <select
                  className="input"
                  style={{ width: 'auto', maxWidth: 200 }}
                  value={roots.includes(targetDir) ? targetDir : ''}
                  onChange={(e) => e.target.value && setTargetDir(e.target.value)}
                >
                  <option value="">Switch root...</option>
                  {roots.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {mode === 'github' ? (
            !hasToken ? (
              <div className="banner banner-warning" style={{ flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound size={16} />
                  Add a GitHub token to browse repos in-app — or open GitHub directly and paste the URL.
                </span>
                <div className="actions-cell">
                  <a
                    className="btn btn-sm"
                    href={githubReposUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={12} />
                    {cleanUser ? `Open github.com/${cleanUser} Repos` : 'Open GitHub'}
                  </a>
                  {!cleanUser && (
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        onClose();
                        onOpenCredentials();
                      }}
                    >
                      Set GitHub Username
                    </button>
                  )}
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      onClose();
                      onOpenCredentials();
                    }}
                  >
                    Add GitHub Key
                  </button>
                </div>
              </div>
            ) : (
              <div className="field">
                <label>Select a Repository from GitHub</label>
                <div className="search-box">
                  <Search size={14} />
                  <input
                    type="text"
                    placeholder="Filter your GitHub repos..."
                    value={ghSearch}
                    onChange={(e) => setGhSearch(e.target.value)}
                  />
                </div>

                {ghError && <div className="banner banner-danger">{ghError}</div>}

                {loadingGh ? (
                  <div className="empty-state" style={{ padding: 24 }}>
                    <Loader2 size={20} className="spin" />
                    <div>Loading repositories from GitHub...</div>
                  </div>
                ) : (
                  <div className="github-repo-list">
                    {filteredGhRepos.length === 0 ? (
                      <div className="empty-state" style={{ padding: 20 }}>
                        No repositories match your search.
                      </div>
                    ) : (
                      filteredGhRepos.map((r) => {
                        const alreadyExists = checkAlreadyInFolder(r);
                        const isSelected = selectedGhId === r.id;
                        return (
                          <div
                            key={r.id}
                            className={`github-repo-row ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleSelectGhRepo(r)}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <strong>{r.fullName}</strong>
                                {r.private ? (
                                  <span className="badge badge-warning">
                                    <Lock size={10} /> Private
                                  </span>
                                ) : (
                                  <span className="badge badge-muted">Public</span>
                                )}
                                {alreadyExists && (
                                  <span className="badge badge-success">
                                    <CheckCircle2 size={10} /> Already in folder
                                  </span>
                                )}
                              </div>
                              {r.description && (
                                <div className="help-text" style={{ marginTop: 2 }}>
                                  {r.description}
                                </div>
                              )}
                            </div>
                            <span className="subtext" style={{ fontFamily: 'var(--font-sans)' }}>
                              {r.updatedAt ? formatRelativeTime(r.updatedAt) : ''}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="field">
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span>Git Repository URL (or GitHub owner/repo)</span>
                <div className="actions-cell">
                  <a
                    className="btn btn-sm"
                    href={githubReposUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={12} />
                    {cleanUser ? `Open github.com/${cleanUser} Repos` : 'Open GitHub'}
                  </a>
                  {!cleanUser && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => {
                        onClose();
                        onOpenCredentials();
                      }}
                    >
                      Set GitHub Username
                    </button>
                  )}
                </div>
              </label>
              <input
                className="input mono"
                type="text"
                placeholder={
                  cleanUser
                    ? `https://github.com/${cleanUser}/my-repo.git or my-repo`
                    : 'https://github.com/username/my-repo.git or username/my-repo'
                }
                value={repoUrl}
                onChange={(e) => handleUrlChange(e.target.value)}
                autoFocus
              />
              {suggestedFullUrl && (
                <div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setRepoUrl(suggestedFullUrl);
                      if (!folderEdited) {
                        setFolderName(deriveFolderName(suggestedFullUrl));
                      }
                    }}
                  >
                    Use <span className="mono">{suggestedFullUrl}</span>
                  </button>
                </div>
              )}
              <span className="help-text">
                Works with HTTPS GitHub URLs (uses your saved token or Windows Git credentials) or shorthand <code>owner/repo</code>.
              </span>
            </div>
          )}

          <div className="field">
            <label>Local Folder Name</label>
            <input
              className="input mono"
              type="text"
              placeholder="Auto-filled from repo name"
              value={folderName}
              onChange={(e) => handleFolderNameChange(e.target.value)}
            />
          </div>

          {previewPath && (
            <div className="banner" style={{ background: 'var(--accent-soft)', border: '1px solid rgba(79, 140, 255, 0.35)' }}>
              <span>
                Will create: <strong className="mono">{previewPath}</strong>
              </span>
            </div>
          )}

          {error && <div className="banner banner-danger">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={cloning}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={cloning || !targetDir.trim() || !repoUrl.trim()}
            onClick={handleClone}
          >
            {cloning ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
            {cloning ? 'Cloning...' : 'Clone / Import Repo'}
          </button>
        </div>
      </div>
    </div>
  );
}
