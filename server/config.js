import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');
export const CREDS_PATH = path.join(ROOT_DIR, 'credentials.json');

export const DEFAULT_CONFIG = {
  roots: ['D:\\Projects'],
  port: 3456,
  maxDepth: 4,
  ignoreDirs: [
    'node_modules',
    '.git',
    'dist',
    'build',
    '.next',
    '.venv',
    'venv',
    'bin',
    'obj',
    '__pycache__',
    '.vs',
    '$RECYCLE.BIN',
    '.cache',
    'System Volume Information',
  ],
  syncHistory: {},
};

export function normalizePathForCompare(p) {
  const resolved = path.resolve(String(p || ''));
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function loadConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      saveConfig(DEFAULT_CONFIG);
      return structuredClone(DEFAULT_CONFIG);
    }
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      roots: Array.isArray(parsed.roots) && parsed.roots.length > 0
        ? parsed.roots.map((r) => String(r).trim()).filter(Boolean)
        : [...DEFAULT_CONFIG.roots],
      port: Number.isInteger(parsed.port) && parsed.port > 0 ? parsed.port : DEFAULT_CONFIG.port,
      maxDepth: Number.isInteger(parsed.maxDepth) && parsed.maxDepth >= 1 && parsed.maxDepth <= 10
        ? parsed.maxDepth
        : DEFAULT_CONFIG.maxDepth,
      ignoreDirs: Array.isArray(parsed.ignoreDirs)
        ? parsed.ignoreDirs.map((d) => String(d).trim()).filter(Boolean)
        : [...DEFAULT_CONFIG.ignoreDirs],
      syncHistory: parsed.syncHistory && typeof parsed.syncHistory === 'object'
        ? parsed.syncHistory
        : {},
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(nextConfig) {
  const sanitized = {
    roots: Array.isArray(nextConfig.roots)
      ? Array.from(new Set(nextConfig.roots.map((r) => String(r).trim()).filter(Boolean)))
      : [...DEFAULT_CONFIG.roots],
    port: Number.isInteger(Number(nextConfig.port)) && Number(nextConfig.port) > 0
      ? Number(nextConfig.port)
      : DEFAULT_CONFIG.port,
    maxDepth: Number.isInteger(Number(nextConfig.maxDepth)) && Number(nextConfig.maxDepth) >= 1 && Number(nextConfig.maxDepth) <= 10
      ? Number(nextConfig.maxDepth)
      : DEFAULT_CONFIG.maxDepth,
    ignoreDirs: Array.isArray(nextConfig.ignoreDirs)
      ? Array.from(new Set(nextConfig.ignoreDirs.map((d) => String(d).trim()).filter(Boolean)))
      : [...DEFAULT_CONFIG.ignoreDirs],
    syncHistory: nextConfig.syncHistory && typeof nextConfig.syncHistory === 'object'
      ? nextConfig.syncHistory
      : {},
  };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(sanitized, null, 2), 'utf8');
  return sanitized;
}

export function recordSync(repoPath, action, configPathOverride) {
  const cfg = loadConfig();
  const key = normalizePathForCompare(repoPath);
  const entry = { at: new Date().toISOString(), action };
  cfg.syncHistory[key] = entry;
  if (configPathOverride) {
    fs.writeFileSync(configPathOverride, JSON.stringify(cfg, null, 2), 'utf8');
  } else {
    saveConfig(cfg);
  }
  return entry;
}

export function getSyncEntry(config, repoPath) {
  const key = normalizePathForCompare(repoPath);
  return config?.syncHistory?.[key] || null;
}

export function isPathAllowed(targetPath, config) {
  if (!targetPath || typeof targetPath !== 'string') return false;
  const resolvedTarget = normalizePathForCompare(targetPath);
  const roots = Array.isArray(config?.roots) ? config.roots : [];
  for (const root of roots) {
    if (!root) continue;
    const resolvedRoot = normalizePathForCompare(root);
    if (resolvedTarget === resolvedRoot) return true;
    const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
    if (resolvedTarget.startsWith(rootWithSep)) return true;
  }
  return false;
}

export function isSubpathSafe(rootPath, candidatePath) {
  const resolvedRoot = normalizePathForCompare(rootPath);
  const resolvedCandidate = normalizePathForCompare(candidatePath);
  if (resolvedCandidate === resolvedRoot) return true;
  const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
  return resolvedCandidate.startsWith(rootWithSep);
}

// --- Credentials Management (credentials.json) ---

export function maskToken(token) {
  if (!token || typeof token !== 'string') return '';
  if (token.length <= 8) return '••••';
  return `${token.slice(0, 4)}••••••••${token.slice(-4)}`;
}

export function loadCredentials(credsPath = CREDS_PATH) {
  try {
    if (!fs.existsSync(credsPath)) {
      return { githubUsername: '', githubToken: '' };
    }
    const raw = fs.readFileSync(credsPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      githubUsername: typeof parsed.githubUsername === 'string' ? parsed.githubUsername.trim() : '',
      githubToken: typeof parsed.githubToken === 'string' ? parsed.githubToken.trim() : '',
    };
  } catch {
    return { githubUsername: '', githubToken: '' };
  }
}

export function saveCredentials({ githubUsername, githubToken }, credsPath = CREDS_PATH) {
  const existing = loadCredentials(credsPath);
  const nextUsername = typeof githubUsername === 'string' ? githubUsername.trim() : existing.githubUsername;
  const nextToken = typeof githubToken === 'string' && githubToken.trim() !== ''
    ? githubToken.trim()
    : existing.githubToken;

  const payload = {
    githubUsername: nextUsername,
    githubToken: nextToken,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(credsPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  return getPublicCredentialsInfo(credsPath);
}

export function clearCredentials(credsPath = CREDS_PATH) {
  if (fs.existsSync(credsPath)) {
    fs.unlinkSync(credsPath);
  }
  return getPublicCredentialsInfo(credsPath);
}

export function getPublicCredentialsInfo(credsPath = CREDS_PATH) {
  const creds = loadCredentials(credsPath);
  return {
    hasToken: Boolean(creds.githubToken),
    githubUsername: creds.githubUsername,
    tokenPreview: creds.githubToken ? maskToken(creds.githubToken) : '',
  };
}
