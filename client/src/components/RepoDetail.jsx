import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileDiff,
  FolderOpen,
  GitBranch,
  History,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  Upload,
  UploadCloud,
  User,
} from 'lucide-react';
import {
  formatFullDate,
  formatRelativeTime,
  getDirtyCount,
  getReasonMeta,
  getTrackedDirtyCount,
} from '../utils.js';
import ChangesAndDiff from './ChangesAndDiff.jsx';
import CommitHistoryTab from './CommitHistoryTab.jsx';
import FileExplorerTab from './FileExplorerTab.jsx';
import PublishModal from './PublishModal.jsx';

function remoteUrlToWebUrl(remoteUrl) {
  if (!remoteUrl) return null;
  const trimmed = remoteUrl.trim();
  const sshMatch = trimmed.match(/^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?$/i);
  if (sshMatch) return `https://github.com/${sshMatch[1]}`;
  const httpsMatch = trimmed.match(/^https?:\/\/(?:[^@]+@)?github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i);
  if (httpsMatch) return `https://github.com/${httpsMatch[1]}`;
  return null;
}

export default function RepoDetail({
  repo,
  hasToken,
  githubUsername,
  onOpenCredentials,
  onRepoAction,
  busyAction,
  onRefreshRepo,
  onOpenExplorer,
  onNotify,
  onRepoUpdated,
}) {
  const [activeTab, setActiveTab] = useState('changes');
  const [selectedDiffTarget, setSelectedDiffTarget] = useState(null);
  const [showPublishModal, setShowPublishModal] = useState(false);

  useEffect(() => {
    setSelectedDiffTarget(null);
  }, [repo?.path]);

  if (!repo) return null;

  const dirtyCount = getDirtyCount(repo);
  const trackedDirtyCount = getTrackedDirtyCount(repo);
  const untrackedCount = repo.counts?.untracked || 0;

  const handleOpenFileDiff = (filePath, staged = false) => {
    setSelectedDiffTarget({ file: filePath, staged });
    setActiveTab('changes');
  };

  return (
    <>
      <div className="detail-header">
        <div className="detail-top">
          <div>
            <div className="detail-title-row">
              <h1 className="detail-title">{repo.name}</h1>

              {repo.isEqual ? (
                repo.lastFetchAt ? (
                  <span
                    className="badge badge-success"
                    title={`Matches remote as of ${formatFullDate(repo.lastFetchAt)}`}
                  >
                    <CheckCircle2 size={12} /> Equal · Checked {formatRelativeTime(repo.lastFetchAt)}
                  </span>
                ) : (
                  <span
                    className="badge badge-local-clean"
                    title="Clean locally, click Fetch to check GitHub for remote updates"
                  >
                    <CheckCircle2 size={12} /> Local Clean (Unfetched)
                  </span>
                )
              ) : repo.isUntrackedOnly ? (
                repo.lastFetchAt ? (
                  <span
                    className="badge badge-teal"
                    title={`All tracked files match remote as of ${formatFullDate(repo.lastFetchAt)}. Only untracked local file(s) exist.`}
                  >
                    <CheckCircle2 size={12} /> Equal (+{untrackedCount} untracked) · Checked {formatRelativeTime(repo.lastFetchAt)}
                  </span>
                ) : (
                  <span
                    className="badge badge-teal-dashed"
                    title="All tracked files are clean locally, with untracked local file(s). Click Fetch to check GitHub."
                  >
                    <CheckCircle2 size={12} /> Local Clean (+{untrackedCount} untracked · Unfetched)
                  </span>
                )
              ) : (
                <span className="badge badge-warning">Not Equal</span>
              )}

              {!repo.isUntrackedOnly && trackedDirtyCount > 0 && (
                <span className="badge badge-warning">{trackedDirtyCount} changed</span>
              )}
              {!repo.isUntrackedOnly && untrackedCount > 0 && (
                <span className="badge badge-purple">{untrackedCount} untracked</span>
              )}
              {repo.ahead > 0 && (
                <span className="badge badge-warning">
                  <ArrowUp size={11} /> {repo.ahead} ahead
                </span>
              )}
              {repo.behind > 0 && (
                <span className="badge badge-info">
                  <ArrowDown size={11} /> {repo.behind} behind
                </span>
              )}
              {repo.reasons
                ?.filter((r) => !['modified', 'untracked', 'ahead', 'behind'].includes(r))
                .map((reason) => {
                  const meta = getReasonMeta(reason);
                  return (
                    <span key={reason} className={`badge ${meta.className}`}>
                      {meta.label}
                    </span>
                  );
                })}
            </div>
            <div className="subtext" style={{ marginTop: 4 }}>
              {repo.path}
            </div>
          </div>

          <div className="action-bar">
            {!repo.remoteUrl && (
              <button
                className="btn btn-primary"
                onClick={() => setShowPublishModal(true)}
                title="Create a GitHub repository or connect an existing remote URL"
              >
                <UploadCloud size={14} />
                Publish to GitHub
              </button>
            )}
            <button
              className="btn"
              disabled={Boolean(busyAction)}
              onClick={() => onRepoAction(repo.path, 'fetch')}
              title="Check remote for new commits without modifying local files"
            >
              {busyAction === 'fetch' ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
              Fetch
            </button>
            <button
              className="btn"
              disabled={Boolean(busyAction)}
              onClick={() => onRepoAction(repo.path, 'pull')}
              title="Download and merge remote changes into local files"
            >
              {busyAction === 'pull' ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
              Pull
            </button>
            <button
              className="btn"
              disabled={Boolean(busyAction)}
              onClick={() => onRepoAction(repo.path, 'push')}
              title="Upload local commits to remote"
            >
              {busyAction === 'push' ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
              Push
            </button>
            <button
              className="btn btn-primary"
              disabled={Boolean(busyAction)}
              onClick={() => onRepoAction(repo.path, 'sync')}
              title="Run Pull then Push"
            >
              {busyAction === 'sync' ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
              Sync
            </button>
            <button
              className="btn btn-icon"
              onClick={() => onRefreshRepo(repo.path)}
              title="Refresh status"
            >
              <RefreshCw size={14} />
            </button>
            <button
              className="btn btn-icon"
              onClick={() => onOpenExplorer(repo.path)}
              title="Open in Windows File Explorer"
            >
              <ExternalLink size={14} />
            </button>
          </div>
        </div>

        <div className="detail-meta-bar">
          <span className="meta-item">
            <GitBranch size={13} color="var(--accent)" />
            <strong className="mono">{repo.branch}</strong>
            {repo.upstream && (
              <span style={{ color: 'var(--text-muted)' }}>→ {repo.upstream}</span>
            )}
          </span>

          <span className="meta-item" title={formatFullDate(repo.lastSyncAt)}>
            <Clock size={13} color="var(--text-muted)" />
            Last sync: <strong>{repo.lastSyncAt ? formatRelativeTime(repo.lastSyncAt) : 'Never'}</strong>
          </span>

          <span className="meta-item" title={formatFullDate(repo.lastCommit?.date)}>
            <User size={13} color="var(--text-muted)" />
            Last commit by: <strong>{repo.lastCommit?.author || 'No commits yet'}</strong>
            {repo.lastCommit?.date && (
              <span style={{ color: 'var(--text-muted)' }}>
                ({formatRelativeTime(repo.lastCommit.date)})
              </span>
            )}
          </span>

          {repo.remoteUrl && (() => {
            const webUrl = remoteUrlToWebUrl(repo.remoteUrl);
            if (webUrl) {
              return (
                <a
                  href={webUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="meta-item mono"
                  style={{ fontSize: 11.5, color: 'var(--accent)', textDecoration: 'none' }}
                  title="Open repository on GitHub"
                >
                  <LinkIcon size={12} />
                  {repo.remoteUrl}
                  <ExternalLink size={11} />
                </a>
              );
            }
            return (
              <span className="meta-item mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                <LinkIcon size={12} />
                {repo.remoteUrl}
              </span>
            );
          })()}
        </div>
      </div>

      <div className="tabs">
        <button
          className={`tab-btn ${activeTab === 'changes' ? 'active' : ''}`}
          onClick={() => setActiveTab('changes')}
        >
          <FileDiff size={15} />
          Changes &amp; Commit
          {dirtyCount > 0 && <span className="badge badge-warning">{dirtyCount}</span>}
        </button>
        <button
          className={`tab-btn ${activeTab === 'explorer' ? 'active' : ''}`}
          onClick={() => setActiveTab('explorer')}
        >
          <FolderOpen size={15} />
          File Explorer
        </button>
        <button
          className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <History size={15} />
          Commit History
        </button>
      </div>

      {activeTab === 'changes' && (
        <ChangesAndDiff
          key={repo.path}
          repo={repo}
          initialTarget={selectedDiffTarget}
          onNotify={onNotify}
          onRepoUpdated={onRepoUpdated}
        />
      )}

      {activeTab === 'explorer' && (
        <FileExplorerTab
          rootPath={repo.path}
          isGitRepo={true}
          onInspectFile={handleOpenFileDiff}
          onOpenExplorer={onOpenExplorer}
          onRepoUpdated={onRepoUpdated}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'history' && (
        <CommitHistoryTab repoPath={repo.path} refreshKey={repo.lastCommit?.hash || repo.lastSyncAt} />
      )}

      {showPublishModal && (
        <PublishModal
          repo={repo}
          hasToken={hasToken}
          githubUsername={githubUsername}
          onClose={() => setShowPublishModal(false)}
          onPublished={onRepoUpdated}
          onOpenCredentials={onOpenCredentials}
          onNotify={onNotify}
        />
      )}
    </>
  );
}
