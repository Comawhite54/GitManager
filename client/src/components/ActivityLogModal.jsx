import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { formatFullDate, formatRelativeTime } from '../utils.js';

function getLevelBadgeClass(level) {
  if (level === 'error') return 'badge-danger';
  if (level === 'success') return 'badge-success';
  if (level === 'warning') return 'badge-warning';
  return 'badge-info';
}

export default function ActivityLogModal({ onClose, onNotify }) {
  const [logs, setLogs] = useState([]);
  const [retentionDays, setRetentionDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [level, setLevel] = useState('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  const load = async (targetLevel = level) => {
    setLoading(true);
    try {
      const res = await api.getLogs(targetLevel, 500);
      setLogs(res.logs || []);
      if (res.retentionDays) setRetentionDays(res.retentionDays);
    } catch (err) {
      onNotify?.('error', `Failed to load logs: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(level);
  }, [level]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (entry) =>
        (entry.message || '').toLowerCase().includes(q) ||
        (entry.detail || '').toLowerCase().includes(q) ||
        (entry.repoName || '').toLowerCase().includes(q) ||
        (entry.action || '').toLowerCase().includes(q)
    );
  }, [logs, search]);

  const handleClear = async () => {
    try {
      await api.clearLogs();
      setLogs([]);
      onNotify?.('info', 'Activity log cleared.');
    } catch (err) {
      onNotify?.('error', `Failed to clear logs: ${err.message}`);
    }
  };

  const handleCopy = async (entry) => {
    const text = [
      `[${formatFullDate(entry.timestamp)}] [${entry.level.toUpperCase()}]${entry.action ? ` [${entry.action}]` : ''}${entry.repoName ? ` ${entry.repoName}` : ''}`,
      entry.message,
      entry.detail,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1500);
    } catch {
      onNotify?.('error', 'Could not copy to clipboard.');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 820, maxHeight: '88vh' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            <ScrollText size={18} color="var(--accent)" />
            Activity &amp; Error Log ({retentionDays}-day retention)
          </h2>
          <div className="actions-cell">
            <button className="btn btn-sm" onClick={() => load(level)} title="Refresh logs">
              <RefreshCw size={13} /> Refresh
            </button>
            <button
              className="btn btn-sm btn-danger"
              disabled={logs.length === 0}
              onClick={handleClear}
              title="Clear all saved logs"
            >
              <Trash2 size={13} /> Clear Logs
            </button>
            <button className="btn btn-icon btn-ghost" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div className="filter-pills">
              <button className={`pill ${level === 'all' ? 'active' : ''}`} onClick={() => setLevel('all')}>
                All
              </button>
              <button className={`pill ${level === 'error' ? 'active' : ''}`} onClick={() => setLevel('error')}>
                Errors
              </button>
              <button className={`pill ${level === 'success' ? 'active' : ''}`} onClick={() => setLevel('success')}>
                Success
              </button>
              <button className={`pill ${level === 'info' ? 'active' : ''}`} onClick={() => setLevel('info')}>
                Info
              </button>
            </div>

            <div className="search-box" style={{ minWidth: 240, flex: '1 1 240px', maxWidth: 340 }}>
              <Search size={14} />
              <input
                type="text"
                placeholder="Search repo, action, or message..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              background: 'var(--bg)',
              overflowY: 'auto',
              maxHeight: '58vh',
            }}
          >
            {loading ? (
              <div className="empty-state" style={{ padding: 32 }}>
                <Loader2 size={20} className="spin" />
                <div>Loading activity log...</div>
              </div>
            ) : filtered.length === 0 ? (
              <div className="empty-state" style={{ padding: 32 }}>
                <ScrollText size={24} />
                <div>No log entries found.</div>
              </div>
            ) : (
              filtered.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: '10px 12px',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className={`badge ${getLevelBadgeClass(entry.level)}`}>
                        {entry.level.toUpperCase()}
                      </span>
                      {entry.action && (
                        <span className="badge badge-muted mono">{entry.action}</span>
                      )}
                      {entry.repoName && (
                        <strong style={{ fontSize: 12.5 }}>{entry.repoName}</strong>
                      )}
                      <span className="subtext" style={{ fontFamily: 'var(--font-sans)' }} title={formatFullDate(entry.timestamp)}>
                        {formatRelativeTime(entry.timestamp)} · {formatFullDate(entry.timestamp)}
                      </span>
                    </div>
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => handleCopy(entry)}
                      title="Copy log entry"
                    >
                      {copiedId === entry.id ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
                      {copiedId === entry.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div style={{ fontSize: 12.5, color: 'var(--text)' }}>{entry.message}</div>

                  {entry.detail && (
                    <pre
                      className="mono"
                      style={{
                        margin: '4px 0 0',
                        padding: '7px 9px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: 11.5,
                        color: entry.level === 'error' ? 'var(--danger)' : 'var(--text-secondary)',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {entry.detail}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>

          <span className="help-text">
            Logs are saved locally in <code>logs.jsonl</code> (git-ignored) and entries older than {retentionDays} days are pruned automatically.
          </span>
        </div>
      </div>
    </div>
  );
}
