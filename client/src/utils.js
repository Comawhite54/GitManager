export function formatRelativeTime(isoDate) {
  if (!isoDate) return 'Never';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  const diffYr = Math.floor(diffDay / 365);
  return `${diffYr}y ago`;
}

export function formatFullDate(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getStatusDotClass(repo) {
  if (!repo) return 'dot-muted';
  if (repo.reasons?.includes('conflict') || repo.reasons?.includes('diverged') || repo.reasons?.includes('error')) {
    return 'dot-danger';
  }
  if (repo.isEqual) return 'dot-success';
  if (repo.isUntrackedOnly) return 'dot-teal';
  if (repo.isDirty || repo.ahead > 0 || repo.behind > 0) return 'dot-warning';
  return 'dot-muted';
}

export function getReasonMeta(reason) {
  switch (reason) {
    case 'modified':
      return { label: 'Modified', className: 'badge-warning' };
    case 'untracked':
      return { label: 'Untracked', className: 'badge-purple' };
    case 'ahead':
      return { label: 'Ahead', className: 'badge-warning' };
    case 'behind':
      return { label: 'Behind', className: 'badge-info' };
    case 'diverged':
      return { label: 'Diverged', className: 'badge-danger' };
    case 'conflict':
      return { label: 'Conflict', className: 'badge-danger' };
    case 'no_remote':
      return { label: 'Local Only', className: 'badge-muted' };
    case 'error':
      return { label: 'Error', className: 'badge-danger' };
    default:
      return { label: reason, className: 'badge-muted' };
  }
}

export function getFileStatusMeta(status) {
  switch (status) {
    case 'synced':
      return { label: 'Synced', className: 'badge-success' };
    case 'synced_with_untracked':
      return { label: 'Synced (+untracked)', className: 'badge-teal' };
    case 'staged':
      return { label: 'Staged', className: 'badge-info' };
    case 'modified':
      return { label: 'Modified', className: 'badge-warning' };
    case 'deleted':
      return { label: 'Deleted', className: 'badge-danger' };
    case 'conflicted':
      return { label: 'Conflict', className: 'badge-danger' };
    case 'untracked':
      return { label: 'Out of Git', className: 'badge-purple' };
    case 'out_of_git':
      return { label: 'Out of Git', className: 'badge-purple' };
    case 'ignored':
      return { label: 'Ignored', className: 'badge-muted' };
    default:
      return { label: status, className: 'badge-muted' };
  }
}

export function getDirtyCount(repo) {
  if (!repo?.counts) return 0;
  return (
    (repo.counts.modified || 0) +
    (repo.counts.untracked || 0) +
    (repo.counts.deleted || 0) +
    (repo.counts.staged || 0) +
    (repo.counts.conflicted || 0)
  );
}

export function getTrackedDirtyCount(repo) {
  if (!repo?.counts) return 0;
  return (
    (repo.counts.modified || 0) +
    (repo.counts.deleted || 0) +
    (repo.counts.staged || 0) +
    (repo.counts.conflicted || 0)
  );
}
