import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, EyeOff, FileDiff, GitCommit, Loader2, Minus, Plus } from 'lucide-react';
import { api } from '../api.js';
import ContextMenu from './ContextMenu.jsx';

function DiffViewer({ diffData, loading }) {
  if (loading) {
    return (
      <div className="empty-state">
        <Loader2 size={20} className="spin" />
        <div>Loading diff...</div>
      </div>
    );
  }

  if (!diffData) {
    return (
      <div className="empty-state">
        <FileDiff size={28} />
        <div>Select a changed file to inspect its diff</div>
      </div>
    );
  }

  if (!diffData.diff) {
    return (
      <div className="empty-state">
        <CheckCircle2 size={24} color="var(--success)" />
        <div>No textual diff available for this file.</div>
      </div>
    );
  }

  const lines = diffData.diff.split(/\r?\n/);

  return (
    <div className="diff-body">
      {lines.map((line, i) => {
        let cls = 'diff-line';
        if (line.startsWith('@@')) cls += ' diff-hunk';
        else if (line.startsWith('+') && !line.startsWith('+++')) cls += ' diff-add';
        else if (line.startsWith('-') && !line.startsWith('---')) cls += ' diff-del';
        else if (
          line.startsWith('diff --git') ||
          line.startsWith('index ') ||
          line.startsWith('---') ||
          line.startsWith('+++') ||
          line.startsWith('new file mode')
        ) {
          cls += ' diff-meta';
        }
        return (
          <div key={i} className={cls}>
            {line || ' '}
          </div>
        );
      })}
    </div>
  );
}

export default function ChangesAndDiff({ repo, initialTarget, onNotify, onRepoUpdated }) {
  const [selected, setSelected] = useState(initialTarget || null);
  const [diffData, setDiffData] = useState(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);

  const stagedFiles = useMemo(
    () => (repo.files || []).filter((f) => f.isStaged),
    [repo.files]
  );
  const unstagedFiles = useMemo(
    () => (repo.files || []).filter((f) => f.isUnstaged || f.isUntracked || f.isConflicted),
    [repo.files]
  );

  useEffect(() => {
    if (initialTarget?.file) {
      setSelected(initialTarget);
    }
  }, [initialTarget]);

  useEffect(() => {
    if (!selected) {
      if (unstagedFiles.length > 0) {
        setSelected({ file: unstagedFiles[0].path, staged: false });
      } else if (stagedFiles.length > 0) {
        setSelected({ file: stagedFiles[0].path, staged: true });
      } else {
        setDiffData(null);
      }
      return;
    }

    let cancelled = false;
    setDiffLoading(true);
    api
      .getDiff(repo.path, selected.file, selected.staged)
      .then((res) => {
        if (!cancelled) setDiffData(res);
      })
      .catch(() => {
        if (!cancelled) setDiffData(null);
      })
      .finally(() => {
        if (!cancelled) setDiffLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repo.path, selected, repo.files?.length]);

  const handleStage = async (files) => {
    setWorking(true);
    try {
      const res = await api.stage(repo.path, files);
      onRepoUpdated(res.status);
    } catch (err) {
      onNotify('error', `Stage failed: ${err.message}`);
    } finally {
      setWorking(false);
    }
  };

  const handleUnstage = async (files) => {
    setWorking(true);
    try {
      const res = await api.unstage(repo.path, files);
      onRepoUpdated(res.status);
    } catch (err) {
      onNotify('error', `Unstage failed: ${err.message}`);
    } finally {
      setWorking(false);
    }
  };

  const handleCommit = async () => {
    const msg = commitMessage.trim();
    if (!msg) return;
    setWorking(true);
    try {
      const res = await api.commit(repo.path, msg);
      setCommitMessage('');
      setSelected(null);
      setDiffData(null);
      onRepoUpdated(res.status);
      onNotify('success', `Committed changes in ${repo.name}`);
    } catch (err) {
      onNotify('error', `Commit failed: ${err.message}`);
    } finally {
      setWorking(false);
    }
  };

  const handleIgnore = async (f) => {
    setWorking(true);
    try {
      const isDir = f.path.endsWith('/');
      const res = await api.ignoreItem(repo.path, f.path, isDir);
      onRepoUpdated(res.status);
      onNotify(
        'success',
        res.added
          ? `Added "${res.pattern}" to .gitignore`
          : `"${res.pattern}" is already in .gitignore`
      );
    } catch (err) {
      onNotify('error', `Add to .gitignore failed: ${err.message}`);
    } finally {
      setWorking(false);
    }
  };

  const openChangeContextMenu = (e, f, staged) => {
    e.preventDefault();
    const base = repo.path.replace(/[\\/]+$/, '');
    const fullPath = `${base}\\${f.path.replace(/\//g, '\\').replace(/\\+$/, '')}`;
    const isDir = f.path.endsWith('/');
    const items = [];

    if (staged) {
      items.push({
        label: 'Unstage',
        icon: <Minus size={14} color="var(--warning)" />,
        onClick: () => handleUnstage([f.path]),
      });
    } else {
      items.push({
        label: 'Stage / Track in Git',
        icon: <Plus size={14} color="var(--success)" />,
        onClick: () => handleStage([f.path]),
      });
      if (f.isUntracked) {
        items.push({
          label: 'Add to .gitignore',
          icon: <EyeOff size={14} color="var(--text-secondary)" />,
          onClick: () => handleIgnore(f),
        });
      }
    }

    items.push({ divider: true });
    items.push({
      label: 'Open in Windows Explorer',
      icon: <ExternalLink size={14} />,
      onClick: () => api.openExplorer(fullPath, !isDir).catch((err) => onNotify('error', err.message)),
    });
    items.push({
      label: 'Copy Path',
      icon: <Copy size={14} />,
      onClick: () => {
        navigator.clipboard.writeText(f.path).then(
          () => onNotify('info', 'Copied path'),
          () => onNotify('error', 'Could not copy to clipboard.')
        );
      },
    });

    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  const statusLetter = (f, staged) => {
    if (f.isConflicted) return 'U';
    if (f.isUntracked) return '?';
    return staged ? f.stagedStatus || 'M' : f.worktreeStatus || 'M';
  };

  return (
    <div className="changes-layout">
      <div className="changes-sidebar">
        <div className="file-group">
          <div className="file-group-header">
            <span>Staged Changes ({stagedFiles.length})</span>
            {stagedFiles.length > 0 && (
              <button
                className="btn btn-sm btn-ghost"
                disabled={working}
                onClick={() => handleUnstage([])}
              >
                <Minus size={12} /> Unstage All
              </button>
            )}
          </div>
          <div className="file-list">
            {stagedFiles.length === 0 ? (
              <div style={{ padding: '12px', color: 'var(--text-muted)', fontSize: 12 }}>
                No staged files
              </div>
            ) : (
              stagedFiles.map((f) => {
                const active = selected?.file === f.path && selected?.staged;
                return (
                  <div
                    key={`s:${f.path}`}
                    className={`change-row ${active ? 'active' : ''}`}
                    onClick={() => setSelected({ file: f.path, staged: true })}
                    onContextMenu={(e) => openChangeContextMenu(e, f, true)}
                  >
                    <span className="badge badge-info mono">{statusLetter(f, true)}</span>
                    <span className="change-path" title={f.path}>
                      {f.path}
                    </span>
                    <button
                      className="btn btn-sm btn-ghost"
                      title="Unstage file"
                      disabled={working}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUnstage([f.path]);
                      }}
                    >
                      <Minus size={12} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="file-group">
          <div className="file-group-header">
            <span>Unstaged / Out of Git ({unstagedFiles.length})</span>
            {unstagedFiles.length > 0 && (
              <button
                className="btn btn-sm btn-ghost"
                disabled={working}
                onClick={() => handleStage([])}
              >
                <Plus size={12} /> Stage All
              </button>
            )}
          </div>
          <div className="file-list">
            {unstagedFiles.length === 0 ? (
              <div style={{ padding: '12px', color: 'var(--text-muted)', fontSize: 12 }}>
                Working tree clean
              </div>
            ) : (
              unstagedFiles.map((f) => {
                const active = selected?.file === f.path && !selected?.staged;
                const badgeCls = f.isUntracked
                  ? 'badge-purple'
                  : f.isConflicted
                  ? 'badge-danger'
                  : 'badge-warning';
                return (
                  <div
                    key={`u:${f.path}`}
                    className={`change-row ${active ? 'active' : ''}`}
                    onClick={() => setSelected({ file: f.path, staged: false })}
                    onContextMenu={(e) => openChangeContextMenu(e, f, false)}
                  >
                    <span className={`badge ${badgeCls} mono`}>{statusLetter(f, false)}</span>
                    <span className="change-path" title={f.path}>
                      {f.path}
                    </span>
                    <button
                      className="btn btn-sm btn-ghost"
                      title="Stage file"
                      disabled={working}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStage([f.path]);
                      }}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="commit-box">
          <div style={{ fontWeight: 600, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <GitCommit size={14} color="var(--accent)" />
            Commit Staged Changes
          </div>
          <textarea
            placeholder="Write a clear commit message..."
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                handleCommit();
              }
            }}
          />
          <button
            className="btn btn-primary"
            disabled={working || stagedFiles.length === 0 || !commitMessage.trim()}
            onClick={handleCommit}
          >
            {working ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
            Commit ({stagedFiles.length} staged)
          </button>
          <span className="help-text">Tip: Ctrl+Enter to commit. Stage files with + first.</span>
        </div>
      </div>

      <div className="diff-panel">
        <div className="diff-header">
          <span>
            {selected ? (
              <>
                {selected.file}{' '}
                <span className={`badge ${selected.staged ? 'badge-info' : diffData?.isUntracked ? 'badge-purple' : 'badge-warning'}`}>
                  {selected.staged ? 'Staged' : diffData?.isUntracked ? 'Untracked (Out of Git)' : 'Working Tree'}
                </span>
              </>
            ) : (
              'Diff Viewer'
            )}
          </span>
        </div>
        <DiffViewer diffData={diffData} loading={diffLoading} />
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
}
