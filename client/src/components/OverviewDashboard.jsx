import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FolderGit2,
  FolderPlus,
  FolderX,
  GitBranch,
  Info,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  formatFullDate,
  formatRelativeTime,
  getReasonMeta,
  getTrackedDirtyCount,
} from '../utils.js';

function RepoTable({ repos, sortBy, sortDir, onSort, onSelectRepo, onRepoAction, busyActions }) {
  const sortArrow = (key) => {
    if (sortBy !== key) return '';
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  };

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th onClick={() => onSort('name')}>Local Folder{sortArrow('name')}</th>
            <th onClick={() => onSort('branch')}>Branch{sortArrow('branch')}</th>
            <th onClick={() => onSort('status')}>Equal / Status{sortArrow('status')}</th>
            <th onClick={() => onSort('lastSync')}>Last Sync / Commit{sortArrow('lastSync')}</th>
            <th onClick={() => onSort('author')}>By Whom{sortArrow('author')}</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {repos.map((repo) => {
            const busy = busyActions[repo.path];
            const trackedDirtyCount = getTrackedDirtyCount(repo);
            const untrackedCount = repo.counts?.untracked || 0;
            return (
              <tr key={repo.path}>
                <td>
                  <div className="repo-link" onClick={() => onSelectRepo(repo)}>
                    {repo.name}
                  </div>
                  <div className="subtext" title={repo.path}>
                    {repo.relativePath}
                  </div>
                </td>
                <td>
                  <span className="meta-item mono" style={{ fontSize: 12 }}>
                    <GitBranch size={13} color="var(--text-muted)" />
                    {repo.branch}
                  </span>
                </td>
                <td>
                  <div className="status-chips">
                    {repo.isEqual ? (
                      repo.lastFetchAt ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span
                            className="badge badge-success"
                            title={`Matches remote as of ${formatFullDate(repo.lastFetchAt)}`}
                          >
                            <CheckCircle2 size={11} /> Equal
                          </span>
                          <span className="subtext" style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5 }}>
                            Checked {formatRelativeTime(repo.lastFetchAt)}
                          </span>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span
                            className="badge badge-local-clean"
                            title="Clean locally, but Fetch has not been run yet to check GitHub for remote updates."
                          >
                            <CheckCircle2 size={11} /> Local Clean
                          </span>
                          <span className="subtext" style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5 }}>
                            Not fetched yet
                          </span>
                        </div>
                      )
                    ) : repo.isUntrackedOnly ? (
                      repo.lastFetchAt ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span
                            className="badge badge-teal"
                            title={`All tracked files match remote as of ${formatFullDate(repo.lastFetchAt)}. Only untracked local file(s) exist.`}
                          >
                            <CheckCircle2 size={11} /> Equal (+{untrackedCount} untracked)
                          </span>
                          <span className="subtext" style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5 }}>
                            Checked {formatRelativeTime(repo.lastFetchAt)}
                          </span>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span
                            className="badge badge-teal-dashed"
                            title="All tracked files are clean locally, with untracked local file(s). Click Fetch to verify against GitHub."
                          >
                            <CheckCircle2 size={11} /> Local Clean (+{untrackedCount} untracked)
                          </span>
                          <span className="subtext" style={{ fontFamily: 'var(--font-sans)', fontSize: 10.5 }}>
                            Not fetched yet
                          </span>
                        </div>
                      )
                    ) : (
                      <>
                        <span className="badge badge-warning">Not Equal</span>
                        {trackedDirtyCount > 0 && (
                          <span className="badge badge-warning" title="Modified, staged, deleted, or conflicted tracked files">
                            {trackedDirtyCount} changed
                          </span>
                        )}
                        {untrackedCount > 0 && (
                          <span className="badge badge-purple" title="Untracked (Out of Git) files inside repo">
                            {untrackedCount} untracked
                          </span>
                        )}
                        {repo.ahead > 0 && (
                          <span className="badge badge-warning" title="Local commits not pushed">
                            <ArrowUp size={10} /> {repo.ahead}
                          </span>
                        )}
                        {repo.behind > 0 && (
                          <span className="badge badge-info" title="Remote commits not pulled">
                            <ArrowDown size={10} /> {repo.behind}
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
                      </>
                    )}
                  </div>
                </td>
                <td title={formatFullDate(repo.lastSyncAt || repo.lastCommit?.date)}>
                  <div>
                    {repo.lastFetchAt
                      ? `Fetch: ${formatRelativeTime(repo.lastFetchAt)}`
                      : repo.lastSyncAt
                      ? `Sync: ${formatRelativeTime(repo.lastSyncAt)}`
                      : repo.lastCommit?.date
                      ? formatRelativeTime(repo.lastCommit.date)
                      : 'Never'}
                  </div>
                  {repo.lastCommit?.date && (
                    <div className="subtext" style={{ fontFamily: 'var(--font-sans)' }}>
                      Commit: {formatRelativeTime(repo.lastCommit.date)}
                    </div>
                  )}
                </td>
                <td>
                  <div>{repo.lastCommit?.author || '—'}</div>
                  {repo.lastCommit?.shortHash && (
                    <div className="subtext">{repo.lastCommit.shortHash}</div>
                  )}
                </td>
                <td>
                  <div className="actions-cell">
                    <button
                      className="btn btn-sm"
                      disabled={Boolean(busy)}
                      onClick={() => onRepoAction(repo.path, 'fetch')}
                      title="Fetch (check remote without modifying local files)"
                    >
                      {busy === 'fetch' ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
                      Fetch
                    </button>
                    <button
                      className="btn btn-sm"
                      disabled={Boolean(busy)}
                      onClick={() => onRepoAction(repo.path, 'pull')}
                      title="Pull remote changes into local folder"
                    >
                      {busy === 'pull' ? <Loader2 size={12} className="spin" /> : <Download size={12} />}
                      Pull
                    </button>
                    <button
                      className="btn btn-sm"
                      disabled={Boolean(busy)}
                      onClick={() => onRepoAction(repo.path, 'push')}
                      title="Push local commits to remote"
                    >
                      {busy === 'push' ? <Loader2 size={12} className="spin" /> : <Upload size={12} />}
                      Push
                    </button>
                    <button
                      className="btn btn-sm btn-primary"
                      disabled={Boolean(busy)}
                      onClick={() => onRepoAction(repo.path, 'sync')}
                      title="Sync (Pull then Push)"
                    >
                      {busy === 'sync' ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
                      Sync
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function OverviewDashboard({
  repos,
  outOfGitFolders,
  summary,
  missingRoots,
  roots,
  groupPath,
  groupName,
  filter,
  onFilterChange,
  search,
  onSelectRepo,
  onSelectOutOfGit,
  onRepoAction,
  busyActions,
  onOpenSettings,
  onOpenClone,
}) {
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState('asc');

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const sortList = (list) =>
    [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (sortBy === 'branch') cmp = (a.branch || '').localeCompare(b.branch || '');
      if (sortBy === 'status') {
        const rank = (r) => (r.isEqual ? 2 : r.isUntrackedOnly ? 1 : 0);
        cmp = rank(a) - rank(b);
      }
      if (sortBy === 'lastSync') {
        const ta = new Date(a.lastFetchAt || a.lastSyncAt || a.lastCommit?.date || 0).getTime();
        const tb = new Date(b.lastFetchAt || b.lastSyncAt || b.lastCommit?.date || 0).getTime();
        cmp = ta - tb;
      }
      if (sortBy === 'author') {
        cmp = (a.lastCommit?.author || '').localeCompare(b.lastCommit?.author || '');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

  const scopedRepos = useMemo(() => {
    let list = repos || [];
    if (groupPath) {
      const prefix = groupPath.toLowerCase();
      list = list.filter((r) => r.path.toLowerCase().startsWith(prefix));
    }
    if (filter === 'equal') list = list.filter((r) => r.isEqual);
    if (filter === 'untracked_only') list = list.filter((r) => r.isUntrackedOnly);
    if (filter === 'not_equal') list = list.filter((r) => !r.isEqual && !r.isUntrackedOnly);
    if (filter === 'out_of_git') list = [];

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.relativePath.toLowerCase().includes(q) ||
          (r.branch || '').toLowerCase().includes(q) ||
          (r.lastCommit?.author || '').toLowerCase().includes(q)
      );
    }

    return sortList(list);
  }, [repos, groupPath, filter, search, sortBy, sortDir]);

  const scopedOutOfGit = useMemo(() => {
    let list = outOfGitFolders || [];
    if (groupPath) {
      const prefix = groupPath.toLowerCase();
      list = list.filter((f) => f.path.toLowerCase().startsWith(prefix));
    }
    if (filter === 'equal' || filter === 'untracked_only' || filter === 'not_equal') return [];
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (f) => f.name.toLowerCase().includes(q) || f.relativePath.toLowerCase().includes(q)
      );
    }
    return list;
  }, [outOfGitFolders, groupPath, filter, search]);

  const distinctRoots = useMemo(() => {
    const set = new Set();
    for (const r of roots || []) {
      if (r) set.add(r);
    }
    for (const repo of repos || []) {
      if (repo.rootPath) set.add(repo.rootPath);
    }
    return Array.from(set);
  }, [roots, repos]);

  const isMultiRootOverview = !groupPath && distinctRoots.length > 1;

  const groupedByRoot = useMemo(() => {
    if (!isMultiRootOverview) return [];
    const map = new Map();
    for (const root of distinctRoots) {
      map.set(root.toLowerCase(), { rootPath: root, repos: [] });
    }
    for (const repo of scopedRepos) {
      const key = (repo.rootPath || '').toLowerCase();
      if (!map.has(key)) {
        map.set(key, { rootPath: repo.rootPath || 'Other', repos: [] });
      }
      map.get(key).repos.push(repo);
    }
    return Array.from(map.values());
  }, [isMultiRootOverview, distinctRoots, scopedRepos]);

  return (
    <>
      {missingRoots?.length > 0 && (
        <div className="banner banner-warning">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} />
            Root folder not found: <strong className="mono">{missingRoots.join(', ')}</strong>
          </span>
          <button className="btn btn-sm" onClick={onOpenSettings}>
            Configure Roots
          </button>
        </div>
      )}

      {groupPath && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>{groupName}</h2>
              <div className="subtext" style={{ marginTop: 2 }}>{groupPath}</div>
            </div>
            <button
              className="btn btn-primary"
              onClick={() => onOpenClone(groupPath)}
            >
              <FolderPlus size={14} /> Import / Clone Repo Here
            </button>
          </div>
        </div>
      )}

      <div className="legend-bar">
        <Info size={14} color="var(--accent)" style={{ flexShrink: 0 }} />
        <span>
          <strong style={{ color: 'var(--success)' }}>Equal</strong> = clean locally &amp; matches your last fetched remote
          {' · '}
          <strong style={{ color: 'var(--teal)' }}>Equal (+Untracked)</strong> = all tracked files match remote, only untracked local file(s) exist
          {' · '}
          <strong style={{ color: 'var(--text)' }}>Local Clean</strong> = clean locally, not fetched yet
          {' · '}
          <strong style={{ color: 'var(--warning)' }}>Not Equal</strong> = tracked changes, ahead, or behind
          {' · '}
          <strong style={{ color: 'var(--purple)' }}>Out of Git</strong> = not tracked by Git.
          {' '}
          <span style={{ color: 'var(--text-muted)' }}>
            Tip: Click <strong>Fetch All</strong> in the top bar to verify against GitHub without changing local files.
          </span>
        </span>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card" onClick={() => onFilterChange('all')}>
          <div>
            <div className="kpi-label">Total Git Projects</div>
            <div className="kpi-value">{summary?.totalRepos ?? 0}</div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <FolderGit2 size={20} />
          </div>
        </div>

        <div className="kpi-card" onClick={() => onFilterChange('equal')}>
          <div>
            <div className="kpi-label">Equal / Clean</div>
            <div className="kpi-value" style={{ color: 'var(--success)' }}>
              {summary?.equalCount ?? 0}
            </div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="kpi-card" onClick={() => onFilterChange('untracked_only')}>
          <div>
            <div className="kpi-label">Equal (+Untracked)</div>
            <div className="kpi-value" style={{ color: 'var(--teal)' }}>
              {summary?.untrackedOnlyCount ?? 0}
            </div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="kpi-card" onClick={() => onFilterChange('not_equal')}>
          <div>
            <div className="kpi-label">Not Equal</div>
            <div className="kpi-value" style={{ color: 'var(--warning)' }}>
              {summary?.notEqualCount ?? 0}
            </div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
            <AlertTriangle size={20} />
          </div>
        </div>

        <div className="kpi-card" onClick={() => onFilterChange('out_of_git')}>
          <div>
            <div className="kpi-label">Out of Git Folders</div>
            <div className="kpi-value" style={{ color: 'var(--purple)' }}>
              {summary?.outOfGitCount ?? 0}
            </div>
          </div>
          <div className="kpi-icon" style={{ background: 'var(--purple-soft)', color: 'var(--purple)' }}>
            <FolderX size={20} />
          </div>
        </div>
      </div>

      {filter !== 'out_of_git' && isMultiRootOverview ? (
        groupedByRoot.map((group) => (
          <div className="card" key={group.rootPath}>
            <div className="card-header">
              <div className="card-title">
                <FolderGit2 size={16} color="var(--accent)" />
                <span className="mono" style={{ fontSize: 13 }}>{group.rootPath}</span>
                <span className="badge badge-muted">{group.repos.length}</span>
              </div>
              <button
                className="btn btn-sm btn-primary"
                onClick={() => onOpenClone(group.rootPath)}
              >
                <FolderPlus size={13} /> Import Repo
              </button>
            </div>
            {group.repos.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 16px' }}>
                <div>No Git repositories match the current filter in this folder.</div>
              </div>
            ) : (
              <RepoTable
                repos={group.repos}
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
                onSelectRepo={onSelectRepo}
                onRepoAction={onRepoAction}
                busyActions={busyActions}
              />
            )}
          </div>
        ))
      ) : filter !== 'out_of_git' ? (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <FolderGit2 size={16} color="var(--accent)" />
              <span className="mono" style={{ fontSize: 13 }}>
                {groupPath || distinctRoots[0] || 'Git Repositories'}
              </span>
              <span className="badge badge-muted">{scopedRepos.length}</span>
            </div>
            {(groupPath || distinctRoots[0]) && (
              <button
                className="btn btn-sm btn-primary"
                onClick={() => onOpenClone(groupPath || distinctRoots[0])}
              >
                <FolderPlus size={13} /> Import Repo
              </button>
            )}
          </div>

          {scopedRepos.length === 0 ? (
            <div className="empty-state">
              <FolderGit2 size={28} />
              <div>No Git repositories match the current filter.</div>
            </div>
          ) : (
            <RepoTable
              repos={scopedRepos}
              sortBy={sortBy}
              sortDir={sortDir}
              onSort={handleSort}
              onSelectRepo={onSelectRepo}
              onRepoAction={onRepoAction}
              busyActions={busyActions}
            />
          )}
        </div>
      ) : null}

      {scopedOutOfGit.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <FolderX size={16} color="var(--purple)" />
              Out of Git Folders ({scopedOutOfGit.length})
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Local Folder</th>
                  <th>Path</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {scopedOutOfGit.map((folder) => (
                  <tr key={folder.path}>
                    <td>
                      <div className="repo-link" onClick={() => onSelectOutOfGit(folder)}>
                        {folder.name}
                      </div>
                    </td>
                    <td className="subtext" title={folder.path}>{folder.path}</td>
                    <td>
                      <span className="badge badge-purple">Out of Git</span>
                    </td>
                    <td>
                      <button className="btn btn-sm" onClick={() => onSelectOutOfGit(folder)}>
                        Explore Files
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
