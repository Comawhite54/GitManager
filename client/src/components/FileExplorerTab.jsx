import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileDiff,
  Folder,
  FolderUp,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api.js';
import { formatBytes, formatRelativeTime, getFileStatusMeta } from '../utils.js';
import ContextMenu from './ContextMenu.jsx';

export default function FileExplorerTab({
  rootPath,
  isGitRepo = true,
  onInspectFile,
  onOpenExplorer,
  onRepoUpdated,
  onNotify,
}) {
  const [subpath, setSubpath] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showIgnored, setShowIgnored] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);

  const load = async (targetSubpath) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getFiles(rootPath, targetSubpath, isGitRepo);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSubpath('');
  }, [rootPath, isGitRepo]);

  useEffect(() => {
    load(subpath);
  }, [rootPath, subpath, isGitRepo]);

  const segments = subpath ? subpath.split('/').filter(Boolean) : [];
  const entries = (data?.entries || []).filter((e) => showIgnored || e.status !== 'ignored');

  const navigateUp = () => {
    if (segments.length === 0) return;
    setSubpath(segments.slice(0, -1).join('/'));
  };

  const joinFullPath = (relPosix) => {
    const base = rootPath.replace(/[\\/]+$/, '');
    const rel = relPosix.replace(/\//g, '\\');
    return `${base}\\${rel}`;
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.('info', `Copied ${label}`);
    } catch {
      onNotify?.('error', 'Could not copy to clipboard.');
    }
  };

  const handleRowContextMenu = (e, entry) => {
    e.preventDefault();
    const fullPath = joinFullPath(entry.relativePath);
    const items = [];

    if (isGitRepo) {
      if (['untracked', 'modified', 'deleted', 'synced_with_untracked', 'conflicted'].includes(entry.status)) {
        items.push({
          label: entry.isDirectory ? 'Stage / Track Folder in Git' : 'Stage / Track in Git',
          icon: <Plus size={14} color="var(--success)" />,
          onClick: async () => {
            try {
              const res = await api.stage(rootPath, [entry.relativePath]);
              onRepoUpdated?.(res.status);
              await load(subpath);
              onNotify?.('success', `Staged "${entry.name}" — commit in Changes & Commit to finish tracking.`);
            } catch (err) {
              onNotify?.('error', `Stage failed: ${err.message}`);
            }
          },
        });
      }

      if (entry.status === 'staged') {
        items.push({
          label: 'Unstage',
          icon: <Minus size={14} color="var(--warning)" />,
          onClick: async () => {
            try {
              const res = await api.unstage(rootPath, [entry.relativePath]);
              onRepoUpdated?.(res.status);
              await load(subpath);
              onNotify?.('info', `Unstaged "${entry.name}"`);
            } catch (err) {
              onNotify?.('error', `Unstage failed: ${err.message}`);
            }
          },
        });
      }

      if (entry.status === 'untracked') {
        items.push({
          label: 'Add to .gitignore',
          icon: <EyeOff size={14} color="var(--text-secondary)" />,
          onClick: async () => {
            try {
              const res = await api.ignoreItem(rootPath, entry.relativePath, entry.isDirectory);
              onRepoUpdated?.(res.status);
              await load(subpath);
              onNotify?.(
                'success',
                res.added
                  ? `Added "${res.pattern}" to .gitignore`
                  : `"${res.pattern}" is already in .gitignore`
              );
            } catch (err) {
              onNotify?.('error', `Add to .gitignore failed: ${err.message}`);
            }
          },
        });
      }

      if (!entry.isDirectory && onInspectFile && ['modified', 'untracked', 'staged', 'conflicted'].includes(entry.status)) {
        items.push({
          label: 'View Diff',
          icon: <FileDiff size={14} color="var(--accent)" />,
          onClick: () => onInspectFile(entry.relativePath, entry.status === 'staged'),
        });
      }

      if (items.length > 0) {
        items.push({ divider: true });
      }
    }

    items.push({
      label: 'Open in Windows Explorer',
      icon: <ExternalLink size={14} />,
      onClick: () => api.openExplorer(fullPath, !entry.isDirectory).catch((err) => onNotify?.('error', err.message)),
    });
    items.push({
      label: 'Copy Relative Path',
      icon: <Copy size={14} />,
      onClick: () => copyText(entry.relativePath, 'relative path'),
    });
    items.push({
      label: 'Copy Full Path',
      icon: <Copy size={14} />,
      onClick: () => copyText(fullPath, 'full path'),
    });

    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  return (
    <div className="card">
      <div className="card-header">
        <div className="breadcrumbs">
          <button
            className={`crumb-btn ${segments.length === 0 ? 'current' : ''}`}
            onClick={() => setSubpath('')}
          >
            {rootPath.split(/[\\/]/).pop() || rootPath}
          </button>
          {segments.map((seg, idx) => {
            const target = segments.slice(0, idx + 1).join('/');
            const isCurrent = idx === segments.length - 1;
            return (
              <React.Fragment key={target}>
                <ChevronRight size={13} color="var(--text-muted)" />
                <button
                  className={`crumb-btn ${isCurrent ? 'current' : ''}`}
                  onClick={() => setSubpath(target)}
                >
                  {seg}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="actions-cell">
          <span className="help-text" style={{ marginRight: 6 }}>
            Right-click any file or folder for actions
          </span>
          {isGitRepo && (
            <button
              className="btn btn-sm"
              onClick={() => setShowIgnored((s) => !s)}
              title="Toggle .gitignore files/folders"
            >
              {showIgnored ? <Eye size={12} /> : <EyeOff size={12} />}
              {showIgnored ? 'Hide Ignored' : 'Show Ignored'}
            </button>
          )}
          <button className="btn btn-sm" onClick={() => load(subpath)} title="Refresh directory">
            <RefreshCw size={12} />
          </button>
          <button
            className="btn btn-sm"
            onClick={() => onOpenExplorer(rootPath)}
            title="Open in Windows Explorer"
          >
            <ExternalLink size={12} />
          </button>
        </div>
      </div>

      {error && (
        <div className="banner banner-danger" style={{ margin: 12 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="empty-state">
          <Loader2 size={20} className="spin" />
          <div>Reading folder...</div>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Git Status</th>
                <th>Size</th>
                <th>Modified</th>
              </tr>
            </thead>
            <tbody>
              {segments.length > 0 && (
                <tr style={{ cursor: 'pointer' }} onClick={navigateUp}>
                  <td colSpan={4}>
                    <span className="meta-item">
                      <FolderUp size={14} color="var(--text-muted)" /> ..
                    </span>
                  </td>
                </tr>
              )}

              {entries.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                    Folder is empty (or all entries are ignored).
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const meta = getFileStatusMeta(entry.status);
                  const clickable =
                    entry.isDirectory ||
                    (isGitRepo && onInspectFile && ['modified', 'untracked', 'staged', 'conflicted'].includes(entry.status));

                  return (
                    <tr
                      key={entry.relativePath}
                      style={{ cursor: clickable ? 'pointer' : 'default' }}
                      onContextMenu={(e) => handleRowContextMenu(e, entry)}
                      onClick={() => {
                        if (entry.isDirectory) {
                          setSubpath(entry.relativePath);
                        } else if (clickable) {
                          onInspectFile(entry.relativePath, entry.status === 'staged');
                        }
                      }}
                    >
                      <td>
                        <span className="meta-item">
                          {entry.isDirectory ? (
                            <Folder
                              size={15}
                              color={
                                entry.status === 'synced_with_untracked'
                                  ? 'var(--teal)'
                                  : entry.status === 'untracked' || entry.status === 'out_of_git'
                                  ? 'var(--purple)'
                                  : entry.status === 'modified'
                                  ? 'var(--warning)'
                                  : entry.status === 'ignored'
                                  ? 'var(--text-muted)'
                                  : 'var(--accent)'
                              }
                            />
                          ) : (
                            <File size={15} color="var(--text-muted)" />
                          )}
                          <span style={{ opacity: entry.status === 'ignored' ? 0.65 : 1 }}>
                            {entry.name}
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${meta.className}`}>{meta.label}</span>
                      </td>
                      <td className="subtext">{entry.isDirectory ? 'Folder' : formatBytes(entry.size)}</td>
                      <td className="subtext" style={{ fontFamily: 'var(--font-sans)' }}>
                        {entry.mtime ? formatRelativeTime(entry.mtime) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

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
