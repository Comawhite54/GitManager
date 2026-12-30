import React, { useState } from 'react';
import { ExternalLink, FolderGit2, FolderX, Loader2 } from 'lucide-react';
import FileExplorerTab from './FileExplorerTab.jsx';

export default function OutOfGitView({ folder, onInitRepo, onOpenExplorer }) {
  const [initializing, setInitializing] = useState(false);

  if (!folder) return null;

  const handleInit = async () => {
    setInitializing(true);
    try {
      await onInitRepo(folder.path);
    } finally {
      setInitializing(false);
    }
  };

  return (
    <>
      <div className="detail-header">
        <div className="detail-top">
          <div>
            <div className="detail-title-row">
              <h1 className="detail-title">{folder.name}</h1>
              <span className="badge badge-purple">
                <FolderX size={12} /> Out of Git
              </span>
            </div>
            <div className="subtext" style={{ marginTop: 4 }}>
              {folder.path}
            </div>
          </div>

          <div className="action-bar">
            <button className="btn" onClick={() => onOpenExplorer(folder.path)}>
              <ExternalLink size={14} /> Open in Explorer
            </button>
            <button className="btn btn-primary" disabled={initializing} onClick={handleInit}>
              {initializing ? <Loader2 size={14} className="spin" /> : <FolderGit2 size={14} />}
              Initialize Git Repository
            </button>
          </div>
        </div>

        <div className="banner banner-purple">
          <span>
            This folder is <strong>not tracked by Git</strong>. All files inside it are currently outside version control.
          </span>
        </div>
      </div>

      <FileExplorerTab
        rootPath={folder.path}
        isGitRepo={false}
        onOpenExplorer={onOpenExplorer}
      />
    </>
  );
}
