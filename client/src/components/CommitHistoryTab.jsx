import React, { useEffect, useState } from 'react';
import { Clock, History, Loader2, User } from 'lucide-react';
import { api } from '../api.js';
import { formatFullDate, formatRelativeTime } from '../utils.js';

export default function CommitHistoryTab({ repoPath, refreshKey }) {
  const [commits, setCommits] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getLog(repoPath, 40)
      .then((res) => {
        if (!cancelled) setCommits(res.commits || []);
      })
      .catch(() => {
        if (!cancelled) setCommits([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoPath, refreshKey]);

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          <History size={16} color="var(--accent)" />
          Recent Commits ({commits.length})
        </div>
      </div>

      {loading ? (
        <div className="empty-state">
          <Loader2 size={20} className="spin" />
          <div>Loading history...</div>
        </div>
      ) : commits.length === 0 ? (
        <div className="empty-state">
          <History size={28} />
          <div>No commits yet in this repository.</div>
        </div>
      ) : (
        <div>
          {commits.map((c) => (
            <div className="commit-row" key={c.hash}>
              <div style={{ minWidth: 0 }}>
                <div className="commit-msg">{c.message}</div>
                <div className="commit-meta">
                  <span className="meta-item">
                    <User size={12} /> {c.author}
                  </span>
                  <span className="meta-item" title={formatFullDate(c.date)}>
                    <Clock size={12} /> {formatRelativeTime(c.date)}
                  </span>
                  {c.refs?.map((ref) => (
                    <span key={ref} className="badge badge-info mono">
                      {ref}
                    </span>
                  ))}
                </div>
              </div>
              <span className="commit-hash" title={c.hash}>
                {c.shortHash}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
