import React, { useState } from 'react';
import {
  ExternalLink,
  Github,
  Globe,
  KeyRound,
  Link as LinkIcon,
  Loader2,
  Lock,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../api.js';

export default function PublishModal({
  repo,
  hasToken,
  githubUsername,
  onClose,
  onPublished,
  onOpenCredentials,
  onNotify,
}) {
  const cleanUser = (githubUsername || '').trim();
  const [mode, setMode] = useState(hasToken ? 'create' : 'connect');
  const [repoName, setRepoName] = useState(repo?.name || '');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [remoteUrl, setRemoteUrl] = useState(
    cleanUser && repo?.name ? `https://github.com/${cleanUser}/${repo.name}.git` : ''
  );
  const [pushNow, setPushNow] = useState(Boolean(repo?.lastCommit));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!repo) return null;

  const hasCommits = Boolean(repo.lastCommit);
  const newRepoUrl = `https://github.com/new?name=${encodeURIComponent(repoName.trim() || repo.name || '')}`;

  const handlePublish = async () => {
    setError('');
    if (mode === 'create' && !repoName.trim()) {
      setError('Repository name is required.');
      return;
    }
    if (mode === 'connect' && !remoteUrl.trim()) {
      setError('Remote repository URL is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        mode === 'create'
          ? {
              path: repo.path,
              mode: 'create',
              repoName: repoName.trim(),
              description: description.trim(),
              isPrivate,
              pushNow: hasCommits && pushNow,
            }
          : {
              path: repo.path,
              mode: 'connect',
              remoteUrl: remoteUrl.trim(),
              pushNow: hasCommits && pushNow,
            };

      const res = await api.publishRepo(payload);
      onNotify(
        'success',
        res.pushed
          ? `Published ${repo.name} to GitHub and pushed commits!`
          : `Connected ${repo.name} to ${res.remoteUrl}`
      );
      onPublished(res.status);
      onClose();
    } catch (err) {
      setError(err.message);
      onNotify('error', `Publish failed: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            <UploadCloud size={18} color="var(--accent)" />
            Publish to GitHub
          </h2>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="tabs" style={{ padding: '0 18px' }}>
          <button
            className={`tab-btn ${mode === 'create' ? 'active' : ''}`}
            onClick={() => {
              setMode('create');
              setError('');
            }}
          >
            <Github size={14} /> Create on GitHub
          </button>
          <button
            className={`tab-btn ${mode === 'connect' ? 'active' : ''}`}
            onClick={() => {
              setMode('connect');
              setError('');
            }}
          >
            <LinkIcon size={14} /> Connect Existing URL
          </button>
        </div>

        <div className="modal-body">
          {mode === 'create' ? (
            !hasToken ? (
              <div className="banner banner-warning" style={{ flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound size={16} />
                  Create it directly on GitHub, or add a token for 1-click creation.
                </span>
                <div className="actions-cell">
                  <a
                    className="btn btn-sm"
                    href={newRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={12} /> Create &ldquo;{repo.name}&rdquo; on GitHub
                  </a>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      onClose();
                      onOpenCredentials();
                    }}
                  >
                    Add GitHub Key
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="field">
                  <label>GitHub Repository Name</label>
                  <input
                    className="input mono"
                    type="text"
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    placeholder="my-project"
                  />
                </div>

                <div className="field">
                  <label>Description (optional)</label>
                  <input
                    className="input"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Short description of this project"
                  />
                </div>

                <div className="field">
                  <label>Visibility</label>
                  <div className="input-row">
                    <button
                      type="button"
                      className={`btn ${isPrivate ? 'btn-primary' : ''}`}
                      onClick={() => setIsPrivate(true)}
                    >
                      <Lock size={13} /> Private
                    </button>
                    <button
                      type="button"
                      className={`btn ${!isPrivate ? 'btn-primary' : ''}`}
                      onClick={() => setIsPrivate(false)}
                    >
                      <Globe size={13} /> Public
                    </button>
                  </div>
                </div>
              </>
            )
          ) : (
            <div className="field">
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span>Existing GitHub Repository URL (or owner/repo)</span>
                <a
                  className="btn btn-sm"
                  href={newRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={12} /> Create &ldquo;{repo.name}&rdquo; on GitHub
                </a>
              </label>
              <input
                className="input mono"
                type="text"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                placeholder={
                  cleanUser
                    ? `https://github.com/${cleanUser}/${repo.name}.git`
                    : 'https://github.com/username/repo.git or username/repo'
                }
                autoFocus
              />
              <span className="help-text">
                First create the empty repository on GitHub if it doesn&rsquo;t exist yet, then click <strong>Connect Remote</strong> to attach it as <code>origin</code> for <strong>{repo.name}</strong>.
              </span>
            </div>
          )}

          {hasCommits ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5 }}>
              <input
                type="checkbox"
                className="checkbox"
                checked={pushNow}
                onChange={(e) => setPushNow(e.target.checked)}
              />
              Push existing commits now
            </label>
          ) : (
            <div className="banner banner-warning">
              <span>
                Remote will be connected; make your first commit in <strong>Changes &amp; Commit</strong>, then click <strong>Push</strong>.
              </span>
            </div>
          )}

          {error && <div className="banner banner-danger">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={
              submitting ||
              (mode === 'create' && (!hasToken || !repoName.trim())) ||
              (mode === 'connect' && !remoteUrl.trim())
            }
            onClick={handlePublish}
          >
            {submitting ? <Loader2 size={14} className="spin" /> : <UploadCloud size={14} />}
            {mode === 'create' ? 'Create & Connect' : 'Connect Remote'}
          </button>
        </div>
      </div>
    </div>
  );
}
