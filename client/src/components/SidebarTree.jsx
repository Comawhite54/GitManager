import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderX,
  LayoutGrid,
  Plus,
  Search,
} from 'lucide-react';
import { getStatusDotClass } from '../utils.js';

function nodeMatchesFilter(node, query, filter) {
  const q = query.trim().toLowerCase();

  if (node.type === 'repo') {
    const repo = node.status;
    if (filter === 'equal' && !repo?.isEqual) return false;
    if (filter === 'untracked_only' && !repo?.isUntrackedOnly) return false;
    if (filter === 'not_equal' && (repo?.isEqual || repo?.isUntrackedOnly)) return false;
    if (filter === 'out_of_git') return false;
    if (!q) return true;
    return (
      node.name.toLowerCase().includes(q) ||
      node.relativePath.toLowerCase().includes(q) ||
      (repo?.branch || '').toLowerCase().includes(q) ||
      (repo?.lastCommit?.author || '').toLowerCase().includes(q)
    );
  }

  if (node.type === 'out_of_git') {
    if (filter === 'equal' || filter === 'untracked_only' || filter === 'not_equal') return false;
    if (!q) return true;
    return (
      node.name.toLowerCase().includes(q) ||
      node.relativePath.toLowerCase().includes(q)
    );
  }

  // Group node
  return node.children?.some((c) => nodeMatchesFilter(c, query, filter)) || false;
}

function TreeNode({ node, depth, selectedKey, onSelect, expanded, onToggle, query, filter, onOpenClone }) {
  const hasVisibleSelf = nodeMatchesFilter(node, query, filter);
  const hasVisibleChild = node.children?.some((c) => nodeMatchesFilter(c, query, filter)) || false;
  if (!hasVisibleSelf && !hasVisibleChild) return null;

  const isGroup = node.type === 'group';
  const hasChildren = Boolean(node.children?.length > 0);
  const isExpandable = isGroup || hasChildren;
  const isRoot = depth === 0;
  const isExpanded = Boolean(expanded[node.path]) || Boolean(query.trim()) || filter !== 'all';
  const isSelected = selectedKey === `${node.type}:${node.path}`;
  const paddingLeft = 8 + depth * 14;

  const handleClick = () => {
    if (isGroup) {
      onToggle(node.path);
      onSelect({ type: 'group', path: node.path, name: node.name, node });
    } else {
      onSelect({ type: node.type, path: node.path, name: node.name, node });
    }
  };

  return (
    <div>
      <div
        className={`tree-row ${isSelected ? 'selected' : ''}`}
        style={{ paddingLeft }}
        onClick={handleClick}
        title={node.path}
      >
        <span
          className="tree-chevron"
          onClick={(e) => {
            if (!isExpandable) return;
            e.stopPropagation();
            onToggle(node.path);
          }}
        >
          {isExpandable ? (isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : null}
        </span>

        {node.type === 'group' && (
          isExpanded
            ? <FolderOpen size={14} color="var(--accent)" />
            : <Folder size={14} color="var(--text-secondary)" />
        )}
        {node.type === 'repo' && (
          <FolderGit2
            size={14}
            color={
              node.status?.isEqual
                ? 'var(--success)'
                : node.status?.isUntrackedOnly
                ? 'var(--teal)'
                : node.status?.reasons?.includes('conflict') || node.status?.reasons?.includes('diverged')
                ? 'var(--danger)'
                : 'var(--warning)'
            }
          />
        )}
        {node.type === 'out_of_git' && (
          <FolderX size={14} color="var(--purple)" />
        )}

        <span className={`tree-name ${isRoot ? 'tree-root-path' : ''}`}>
          {isRoot ? node.path : node.name}
        </span>

        <span className="tree-meta">
          {isGroup && onOpenClone && (
            <button
              className="tree-add-btn"
              title={`Import / Clone a Git repo into ${node.path}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenClone(node.path);
              }}
            >
              <Plus size={12} />
            </button>
          )}
          {node.type === 'repo' && node.status && (
            <>
              <span className="tree-branch">{node.status.branch}</span>
              <span className={`status-dot ${getStatusDotClass(node.status)}`} />
            </>
          )}
          {node.type === 'out_of_git' && (
            <span className="status-dot dot-purple" title="Out of Git" />
          )}
        </span>
      </div>

      {isExpandable && isExpanded && node.children?.length > 0 && (
        <div>
          {node.children.map((child) => (
            <TreeNode
              key={`${child.type}:${child.path}`}
              node={child}
              depth={depth + 1}
              selectedKey={selectedKey}
              onSelect={onSelect}
              expanded={expanded}
              onToggle={onToggle}
              query={query}
              filter={filter}
              onOpenClone={onOpenClone}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function SidebarTree({
  tree,
  summary,
  selection,
  onSelect,
  filter,
  onFilterChange,
  search,
  onSearchChange,
  onOpenClone,
}) {
  const [expanded, setExpanded] = useState(() => {
    const init = {};
    for (const root of tree || []) {
      init[root.path] = true;
    }
    return init;
  });

  // Ensure new roots default to expanded
  useEffect(() => {
    if (!tree?.length) return;
    setExpanded((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const root of tree) {
        if (!(root.path in next)) {
          next[root.path] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [tree]);

  const toggle = (folderPath) => {
    setExpanded((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }));
  };

  const selectedKey = selection ? `${selection.type}:${selection.path || ''}` : 'overview:';

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="search-box">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search folders, branches, authors..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        <div className="filter-pills">
          <button
            className={`pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => onFilterChange('all')}
          >
            All
          </button>
          <button
            className={`pill ${filter === 'equal' ? 'active' : ''}`}
            onClick={() => onFilterChange('equal')}
          >
            Equal ({summary?.equalCount ?? 0})
          </button>
          <button
            className={`pill ${filter === 'untracked_only' ? 'active' : ''}`}
            style={
              filter === 'untracked_only'
                ? { background: 'var(--teal-soft)', borderColor: 'rgba(20, 184, 166, 0.5)', color: 'var(--teal)' }
                : (summary?.untrackedOnlyCount ?? 0) > 0
                ? { borderColor: 'rgba(20, 184, 166, 0.35)', color: 'var(--teal)' }
                : undefined
            }
            onClick={() => onFilterChange('untracked_only')}
            title="All tracked files match remote; only untracked local files exist"
          >
            +Untracked ({summary?.untrackedOnlyCount ?? 0})
          </button>
          <button
            className={`pill ${filter === 'not_equal' ? 'active' : ''}`}
            onClick={() => onFilterChange('not_equal')}
          >
            Not Equal ({summary?.notEqualCount ?? 0})
          </button>
          <button
            className={`pill ${filter === 'out_of_git' ? 'active' : ''}`}
            onClick={() => onFilterChange('out_of_git')}
          >
            Out of Git ({summary?.outOfGitCount ?? 0})
          </button>
        </div>
      </div>

      <div
        className={`sidebar-overview-btn ${selectedKey === 'overview:' ? 'active' : ''}`}
        onClick={() => onSelect({ type: 'overview', path: '' })}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <LayoutGrid size={14} />
          Overview Dashboard
        </span>
        <span className="badge badge-muted">{(summary?.totalRepos ?? 0) + (summary?.outOfGitCount ?? 0)}</span>
      </div>

      <div className="sidebar-tree">
        {(!tree || tree.length === 0) ? (
          <div className="empty-state" style={{ padding: '24px 12px', fontSize: 12 }}>
            No folders found. Check your root folders in Settings.
          </div>
        ) : (
          tree.map((rootNode) => (
            <TreeNode
              key={`${rootNode.type}:${rootNode.path}`}
              node={rootNode}
              depth={0}
              selectedKey={selectedKey}
              onSelect={onSelect}
              expanded={expanded}
              onToggle={toggle}
              query={search}
              filter={filter}
              onOpenClone={onOpenClone}
            />
          ))
        )}
      </div>
    </aside>
  );
}
