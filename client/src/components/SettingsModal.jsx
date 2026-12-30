import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FolderCog,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';

export default function SettingsModal({ initialTab = 'roots', onClose, onSaved, onCredentialsChanged, onNotify }) {
  const [tab, setTab] = useState(initialTab);

  // Root config state
  const [roots, setRoots] = useState([]);
  const [newRoot, setNewRoot] = useState('');
  const [maxDepth, setMaxDepth] = useState(4);
  const [ignoreDirsText, setIgnoreDirsText] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Git global commit identity state
  const [gitName, setGitName] = useState('');
  const [gitEmail, setGitEmail] = useState('');
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Credentials state
  const [credInfo, setCredInfo] = useState({ hasToken: false, githubUsername: '', tokenPreview: '' });
  const [githubUsername, setGithubUsername] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [testingCreds, setTestingCreds] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [savingCreds, setSavingCreds] = useState(false);

  useEffect(() => {
    api.getConfig().then((cfg) => {
      setRoots(cfg.roots || []);
      setMaxDepth(cfg.maxDepth || 4);
      setIgnoreDirsText((cfg.ignoreDirs || []).join(', '));
    });
    api.getCredentials().then((info) => {
      setCredInfo(info);
      setGithubUsername(info.githubUsername || '');
    });
    api.getGitIdentity().then((id) => {
      setGitName(id.name || '');
      setGitEmail(id.email || '');
    }).catch(() => {});
  }, []);

  const handleSaveIdentity = async () => {
    setSavingIdentity(true);
    try {
      const res = await api.saveGitIdentity({ name: gitName, email: gitEmail });
      setGitName(res.name);
      setGitEmail(res.email);
      onNotify('success', `Saved global Git identity: ${res.name} <${res.email}>`);
    } catch (err) {
      onNotify('error', `Failed to save Git identity: ${err.message}`);
    } finally {
      setSavingIdentity(false);
    }
  };

  const addRoot = () => {
    const trimmed = newRoot.trim();
    if (!trimmed) return;
    if (!roots.includes(trimmed)) {
      setRoots((prev) => [...prev, trimmed]);
    }
    setNewRoot('');
  };

  const removeRoot = (target) => {
    setRoots((prev) => prev.filter((r) => r !== target));
  };

  const handleSaveConfig = async () => {
    const ignoreDirs = ignoreDirsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setSavingConfig(true);
    try {
      await api.saveConfig({
        roots: roots.length > 0 ? roots : ['D:\\Projects'],
        maxDepth: Number(maxDepth) || 4,
        ignoreDirs,
      });
      onNotify('success', 'Root folder settings saved.');
      onSaved();
      onClose();
    } catch (err) {
      onNotify('error', `Failed to save settings: ${err.message}`);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveCredentials = async () => {
    setSavingCreds(true);
    setTestResult(null);
    try {
      const info = await api.saveCredentials({ githubUsername, githubToken });
      setCredInfo(info);
      setGithubToken('');
      onCredentialsChanged(info);
      onNotify('success', 'GitHub credentials saved locally.');
    } catch (err) {
      onNotify('error', `Failed to save credentials: ${err.message}`);
    } finally {
      setSavingCreds(false);
    }
  };

  const handleTestCredentials = async () => {
    setTestingCreds(true);
    setTestResult(null);
    try {
      const res = await api.testCredentials(githubToken);
      setTestResult({ ok: true, ...res });
    } catch (err) {
      setTestResult({ ok: false, error: err.message });
    } finally {
      setTestingCreds(false);
    }
  };

  const handleClearCredentials = async () => {
    setSavingCreds(true);
    setTestResult(null);
    try {
      const info = await api.clearCredentials();
      setCredInfo(info);
      setGithubUsername('');
      setGithubToken('');
      onCredentialsChanged(info);
      onNotify('info', 'GitHub credentials cleared.');
    } catch (err) {
      onNotify('error', `Failed to clear credentials: ${err.message}`);
    } finally {
      setSavingCreds(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {tab === 'roots' ? <FolderCog size={18} /> : <KeyRound size={18} />}
            Settings
          </h2>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="tabs" style={{ padding: '0 18px' }}>
          <button
            className={`tab-btn ${tab === 'roots' ? 'active' : ''}`}
            onClick={() => setTab('roots')}
          >
            <FolderCog size={14} /> Root Folders
          </button>
          <button
            className={`tab-btn ${tab === 'credentials' ? 'active' : ''}`}
            onClick={() => setTab('credentials')}
          >
            <KeyRound size={14} /> GitHub Account &amp; Token
          </button>
        </div>

        {tab === 'roots' ? (
          <>
            <div className="modal-body">
              <div className="field">
                <label>Folders to Scan</label>
                <div className="input-row">
                  <input
                    className="input mono"
                    type="text"
                    placeholder="e.g. D:\Projects or C:\Work"
                    value={newRoot}
                    onChange={(e) => setNewRoot(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addRoot()}
                  />
                  <button className="btn btn-primary" onClick={addRoot}>
                    <Plus size={14} /> Add
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {roots.map((r) => (
                    <div key={r} className="root-chip">
                      <span>{r}</span>
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => removeRoot(r)}
                        title="Remove root"
                      >
                        <Trash2 size={13} color="var(--danger)" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="field">
                <label>Max Scan Depth</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={10}
                  value={maxDepth}
                  onChange={(e) => setMaxDepth(e.target.value)}
                  style={{ maxWidth: 120 }}
                />
                <span className="help-text">How many subfolder levels deep to look for Git repositories.</span>
              </div>

              <div className="field">
                <label>Ignored Folder Names (comma-separated)</label>
                <input
                  className="input mono"
                  type="text"
                  value={ignoreDirsText}
                  onChange={(e) => setIgnoreDirsText(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={savingConfig} onClick={handleSaveConfig}>
                {savingConfig && <Loader2 size={14} className="spin" />}
                Save &amp; Rescan
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="modal-body">
              <div
                style={{
                  padding: '12px',
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  Git Commit Identity (Global <code>user.name</code> / <code>user.email</code>)
                </div>

                {(!gitName.trim() || !gitEmail.trim()) && (
                  <div className="banner banner-warning">
                    <span>Git requires a name and email before you can commit changes.</span>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="field">
                    <label>Author Name</label>
                    <input
                      className="input"
                      type="text"
                      placeholder="e.g. Your Name"
                      value={gitName}
                      onChange={(e) => setGitName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Author Email</label>
                    <input
                      className="input"
                      type="email"
                      placeholder="e.g. you@example.com"
                      value={gitEmail}
                      onChange={(e) => setGitEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={savingIdentity || !gitName.trim() || !gitEmail.trim()}
                    onClick={handleSaveIdentity}
                  >
                    {savingIdentity && <Loader2 size={12} className="spin" />}
                    Save Identity
                  </button>
                </div>
              </div>

              {credInfo.hasToken ? (
                <div className="banner banner-success">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ShieldCheck size={16} />
                    Token configured ({credInfo.tokenPreview})
                    {credInfo.githubUsername ? ` for ${credInfo.githubUsername}` : ''}
                  </span>
                  <button
                    className="btn btn-sm btn-danger"
                    disabled={savingCreds}
                    onClick={handleClearCredentials}
                  >
                    <Trash2 size={12} /> Clear
                  </button>
                </div>
              ) : (
                <div className="banner banner-warning">
                  <span>No GitHub token saved. HTTPS GitHub repos will fall back to your system Git credentials.</span>
                </div>
              )}

              <div className="field">
                <label>GitHub Username</label>
                <input
                  className="input"
                  type="text"
                  placeholder="e.g. octocat"
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                />
                <span className="help-text">
                  Used to pre-fill direct GitHub links (e.g., <code>https://github.com/&lt;username&gt;?tab=repositories</code> when cloning and <code>https://github.com/&lt;username&gt;/&lt;repo&gt;.git</code> when publishing). You can save just your username without a token.
                </span>
              </div>

              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span>GitHub Personal Access Token (PAT) / API Key (optional)</span>
                  <a
                    href="https://github.com/settings/tokens/new?scopes=repo&description=GitManager"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--accent)', textDecoration: 'none' }}
                  >
                    Generate a token on GitHub <ExternalLink size={11} />
                  </a>
                </label>
                <div className="input-row">
                  <input
                    className="input mono"
                    type={showToken ? 'text' : 'password'}
                    placeholder={
                      credInfo.hasToken
                        ? 'Paste a new token to replace the saved one...'
                        : 'ghp_... or github_pat_...'
                    }
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    className="btn btn-icon"
                    type="button"
                    onClick={() => setShowToken((s) => !s)}
                    title={showToken ? 'Hide token' : 'Show token'}
                  >
                    {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <span className="help-text">
                  Stored locally in <code>credentials.json</code> (git-ignored) and injected automatically
                  for HTTPS GitHub Fetch, Pull, Push, and Sync operations. Never returned to the browser in plaintext.
                </span>
              </div>

              {testResult && (
                <div className={`banner ${testResult.ok ? 'banner-success' : 'banner-danger'}`}>
                  {testResult.ok ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CheckCircle2 size={16} />
                      Connected as <strong>@{testResult.login}</strong>
                      {testResult.scopes?.length > 0 && ` (scopes: ${testResult.scopes.join(', ')})`}
                    </span>
                  ) : (
                    <span>{testResult.error}</span>
                  )}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                className="btn"
                disabled={testingCreds || (!githubToken.trim() && !credInfo.hasToken)}
                onClick={handleTestCredentials}
              >
                {testingCreds ? <Loader2 size={14} className="spin" /> : <ShieldCheck size={14} />}
                Test Token
              </button>
              <button
                className="btn btn-primary"
                disabled={
                  savingCreds ||
                  (githubToken.trim() === '' && githubUsername.trim() === (credInfo.githubUsername || ''))
                }
                onClick={handleSaveCredentials}
              >
                {savingCreds && <Loader2 size={14} className="spin" />}
                Save
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
