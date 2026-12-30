import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FolderPlus,
  GitFork,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  ScrollText,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { api } from './api.js';
import ActivityLogModal from './components/ActivityLogModal.jsx';
import CloneModal from './components/CloneModal.jsx';
import OutOfGitView from './components/OutOfGitView.jsx';
import OverviewDashboard from './components/OverviewDashboard.jsx';
import RepoDetail from './components/RepoDetail.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import SidebarTree from './components/SidebarTree.jsx';

function updateRepoInTree(nodes, updatedRepo) {
  return (nodes || []).map((node) => {
    if (node.type === 'repo' && node.path === updatedRepo.path) {
      return { ...node, status: { ...node.status, ...updatedRepo } };
    }
    if (node.children?.length) {
      return { ...node, children: updateRepoInTree(node.children, updatedRepo) };
    }
    return node;
  });
}

function computeSummary(repos, outOfGitFolders) {
  return {
    totalRepos: repos.length,
    equalCount: repos.filter((r) => r.isEqual).length,
    untrackedOnlyCount: repos.filter((r) => r.isUntrackedOnly).length,
    notEqualCount: repos.filter((r) => !r.isEqual && !r.isUntrackedOnly).length,
    dirtyCount: repos.filter((r) => r.isDirty).length,
    outOfGitCount: outOfGitFolders.length,
  };
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('gm-theme') || 'dark');
  const [scanData, setScanData] = useState({
    tree: [],
    repos: [],
    outOfGitFolders: [],
    summary: { totalRepos: 0, equalCount: 0, untrackedOnlyCount: 0, notEqualCount: 0, dirtyCount: 0, outOfGitCount: 0 },
    missingRoots: [],
  });
  const [loading, setLoading] = useState(true);
  const [fetchingAll, setFetchingAll] = useState(false);
  const [selection, setSelection] = useState({ type: 'overview', path: '' });
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busyActions, setBusyActions] = useState({});
  const [settingsModal, setSettingsModal] = useState(null); // 'roots' | 'credentials' | null
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [unreadErrors, setUnreadErrors] = useState(0);
  const [roots, setRoots] = useState([]);
  const [cloneTargetDir, setCloneTargetDir] = useState(null);
  const [credInfo, setCredInfo] = useState({ hasToken: false, githubUsername: '', tokenPreview: '' });
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('gm-theme', theme);
  }, [theme]);

  const notify = useCallback((type, message) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    if (type === 'error') {
      setUnreadErrors((n) => n + 1);
      // Error toasts stay open until dismissed manually
      return;
    }
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const copyToastText = useCallback(async (message) => {
    try {
      await navigator.clipboard.writeText(message);
    } catch {
      // Ignore clipboard errors
    }
  }, []);

  const runScan = useCallback(async () => {
    setLoading(true);
    try {
      const [data, cfg] = await Promise.all([api.scan(), api.getConfig().catch(() => null)]);
      setScanData(data);
      if (cfg?.roots) setRoots(cfg.roots);
    } catch (err) {
      notify('error', `Scan failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    runScan();
    api.getCredentials().then(setCredInfo).catch(() => {});
  }, [runScan]);

  const handleRepoUpdated = useCallback((updatedStatus) => {
    setScanData((prev) => {
      const repos = prev.repos.map((r) =>
        r.path === updatedStatus.path ? { ...r, ...updatedStatus } : r
      );
      return {
        ...prev,
        repos,
        tree: updateRepoInTree(prev.tree, updatedStatus),
        summary: computeSummary(repos, prev.outOfGitFolders),
      };
    });
  }, []);

  const handleRefreshRepo = useCallback(
    async (repoPath) => {
      try {
        const status = await api.getRepoStatus(repoPath);
        handleRepoUpdated(status);
      } catch (err) {
        notify('error', `Refresh failed: ${err.message}`);
      }
    },
    [handleRepoUpdated, notify]
  );

  const handleRepoAction = useCallback(
    async (repoPath, action) => {
      setBusyActions((prev) => ({ ...prev, [repoPath]: action }));
      try {
        let res;
        if (action === 'fetch') res = await api.fetchRepo(repoPath);
        else if (action === 'pull') res = await api.pullRepo(repoPath);
        else if (action === 'push') res = await api.pushRepo(repoPath);
        else if (action === 'sync') res = await api.syncRepo(repoPath);

        if (res?.status) {
          handleRepoUpdated(res.status);
        }
        const label = action.charAt(0).toUpperCase() + action.slice(1);
        const name = repoPath.split(/[\\/]/).pop();
        notify('success', `${label} succeeded for ${name}`);
      } catch (err) {
        notify('error', `${action.toUpperCase()} failed: ${err.message}`);
      } finally {
        setBusyActions((prev) => {
          const next = { ...prev };
          delete next[repoPath];
          return next;
        });
      }
    },
    [handleRepoUpdated, notify]
  );

  const handleFetchAll = async () => {
    setFetchingAll(true);
    try {
      const res = await api.fetchAll();
      if (res.scan) setScanData(res.scan);
      const okCount = res.results.filter((r) => r.ok).length;
      const failCount = res.results.filter((r) => !r.ok && !r.skipped).length;
      notify(
        failCount > 0 ? 'info' : 'success',
        `Fetched ${okCount} repo(s)${failCount > 0 ? `, ${failCount} failed` : ''}.`
      );
    } catch (err) {
      notify('error', `Fetch All failed: ${err.message}`);
    } finally {
      setFetchingAll(false);
    }
  };

  const handleInitRepo = async (folderPath) => {
    try {
      await api.initRepo(folderPath);
      notify('success', `Initialized Git repository in ${folderPath.split(/[\\/]/).pop()}`);
      await runScan();
      setSelection({ type: 'repo', path: folderPath });
    } catch (err) {
      notify('error', `git init failed: ${err.message}`);
    }
  };

  const handleOpenExplorer = async (folderPath) => {
    try {
      await api.openExplorer(folderPath);
    } catch (err) {
      notify('error', `Could not open explorer: ${err.message}`);
    }
  };

  const handleCloned = async (clonedPath) => {
    setCloneTargetDir(null);
    await runScan();
    setSelection({ type: 'repo', path: clonedPath });
  };

  const defaultCloneDir =
    selection.type === 'group' && selection.path
      ? selection.path
      : roots[0] || scanData.tree?.[0]?.path || '';

  const selectedRepo =
    selection.type === 'repo' ? scanData.repos.find((r) => r.path === selection.path) : null;
  const selectedOutOfGit =
    selection.type === 'out_of_git'
      ? scanData.outOfGitFolders.find((f) => f.path === selection.path)
      : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand" onClick={() => setSelection({ type: 'overview', path: '' })}>
          <div className="brand-icon">
            <GitFork size={17} />
          </div>
          <span>GitManager</span>
          <span className="brand-sub">Local Explorer</span>
        </div>

        <div className="topbar-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setCloneTargetDir(defaultCloneDir)}
            title="Import / Clone a Git repository from GitHub or URL"
          >
            <FolderPlus size={14} />
            Import Repo
          </button>

          <button
            className={`cred-pill ${credInfo.hasToken ? 'connected' : ''}`}
            onClick={() => setSettingsModal('credentials')}
            title="Configure GitHub username & optional Personal Access Token"
          >
            <KeyRound size={13} />
            {credInfo.hasToken
              ? credInfo.githubUsername
                ? `@${credInfo.githubUsername} · Key`
                : 'GitHub Key Saved'
              : credInfo.githubUsername
              ? `@${credInfo.githubUsername}`
              : 'GitHub Account'}
          </button>

          <button
            className="btn btn-sm"
            disabled={loading || fetchingAll}
            onClick={handleFetchAll}
            title="Run read-only git fetch on all repos to check remote status"
          >
            {fetchingAll ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
            Fetch All
          </button>

          <button
            className="btn btn-sm"
            disabled={loading}
            onClick={runScan}
            title="Rescan local folders"
          >
            {loading ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
            Refresh
          </button>

          <button
            className="btn btn-sm"
            onClick={() => {
              setShowLogsModal(true);
              setUnreadErrors(0);
            }}
            title="View 30-day activity & error log"
          >
            <ScrollText size={14} />
            Logs
            {unreadErrors > 0 && <span className="badge badge-danger">{unreadErrors}</span>}
          </button>

          <button
            className="btn btn-icon btn-sm"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title="Toggle light/dark theme"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            className="btn btn-icon btn-sm"
            onClick={() => setSettingsModal('roots')}
            title="Settings"
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      <div className="workspace">
        <SidebarTree
          tree={scanData.tree}
          summary={scanData.summary}
          selection={selection}
          onSelect={(item) => setSelection(item)}
          filter={filter}
          onFilterChange={setFilter}
          search={search}
          onSearchChange={setSearch}
          onOpenClone={(dir) => setCloneTargetDir(dir)}
        />

        <main className="main-pane">
          {loading && scanData.repos.length === 0 ? (
            <div className="empty-state" style={{ marginTop: 80 }}>
              <Loader2 size={28} className="spin" />
              <div>Scanning local folders for Git projects...</div>
            </div>
          ) : selection.type === 'repo' && selectedRepo ? (
            <RepoDetail
              repo={selectedRepo}
              hasToken={credInfo.hasToken}
              githubUsername={credInfo.githubUsername}
              onOpenCredentials={() => setSettingsModal('credentials')}
              onRepoAction={handleRepoAction}
              busyAction={busyActions[selectedRepo.path]}
              onRefreshRepo={handleRefreshRepo}
              onOpenExplorer={handleOpenExplorer}
              onNotify={notify}
              onRepoUpdated={handleRepoUpdated}
            />
          ) : selection.type === 'out_of_git' && selectedOutOfGit ? (
            <OutOfGitView
              folder={selectedOutOfGit}
              onInitRepo={handleInitRepo}
              onOpenExplorer={handleOpenExplorer}
            />
          ) : (
            <OverviewDashboard
              repos={scanData.repos}
              outOfGitFolders={scanData.outOfGitFolders}
              summary={scanData.summary}
              missingRoots={scanData.missingRoots}
              roots={roots}
              groupPath={selection.type === 'group' ? selection.path : ''}
              groupName={selection.type === 'group' ? selection.name : ''}
              filter={filter}
              onFilterChange={setFilter}
              search={search}
              onSelectRepo={(repo) => setSelection({ type: 'repo', path: repo.path })}
              onSelectOutOfGit={(folder) => setSelection({ type: 'out_of_git', path: folder.path })}
              onRepoAction={handleRepoAction}
              busyActions={busyActions}
              onOpenSettings={() => setSettingsModal('roots')}
              onOpenClone={(dir) => setCloneTargetDir(dir)}
            />
          )}
        </main>
      </div>

      {settingsModal && (
        <SettingsModal
          initialTab={settingsModal}
          onClose={() => setSettingsModal(null)}
          onSaved={runScan}
          onCredentialsChanged={setCredInfo}
          onNotify={notify}
        />
      )}

      {cloneTargetDir !== null && (
        <CloneModal
          defaultTargetDir={cloneTargetDir}
          roots={roots}
          existingRepos={scanData.repos}
          hasToken={credInfo.hasToken}
          githubUsername={credInfo.githubUsername}
          onClose={() => setCloneTargetDir(null)}
          onCloned={handleCloned}
          onOpenCredentials={() => setSettingsModal('credentials')}
          onNotify={notify}
        />
      )}

      {showLogsModal && (
        <ActivityLogModal
          onClose={() => setShowLogsModal(false)}
          onNotify={notify}
        />
      )}

      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === 'success' && <CheckCircle2 size={16} color="var(--success)" style={{ flexShrink: 0, marginTop: 1 }} />}
            {t.type === 'error' && <AlertCircle size={16} color="var(--danger)" style={{ flexShrink: 0, marginTop: 1 }} />}
            {t.type === 'info' && <RefreshCw size={15} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />}
            <span style={{ flex: 1, wordBreak: 'break-word' }}>{t.message}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              {t.type === 'error' && (
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ padding: '2px 5px' }}
                  onClick={() => copyToastText(t.message)}
                  title="Copy error message"
                >
                  <Copy size={12} />
                </button>
              )}
              <button
                className="btn btn-sm btn-ghost"
                style={{ padding: '2px 5px' }}
                onClick={() => dismissToast(t.id)}
                title="Dismiss"
              >
                <X size={12} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
