import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, loadCredentials } from './config.js';
import { sanitizeSecrets } from './gitService.js';

export const LOGS_PATH = path.join(ROOT_DIR, 'logs.jsonl');
export const RETENTION_DAYS = 30;
export const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

let lastPruneAt = 0;

function parseLines(raw) {
  const entries = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && parsed.timestamp) {
        entries.push(parsed);
      }
    } catch {
      // Skip corrupted lines
    }
  }
  return entries;
}

export function pruneOldLogs(logsPath = LOGS_PATH, nowMs = Date.now()) {
  if (!fs.existsSync(logsPath)) return 0;
  try {
    const raw = fs.readFileSync(logsPath, 'utf8');
    const entries = parseLines(raw);
    const kept = entries.filter((e) => {
      const ts = new Date(e.timestamp).getTime();
      return Number.isFinite(ts) && nowMs - ts <= RETENTION_MS;
    });
    const removed = entries.length - kept.length;
    if (removed > 0) {
      const nextRaw = kept.map((e) => JSON.stringify(e)).join('\n') + (kept.length ? '\n' : '');
      fs.writeFileSync(logsPath, nextRaw, 'utf8');
    }
    lastPruneAt = nowMs;
    return removed;
  } catch {
    return 0;
  }
}

export function appendLog(
  { level = 'info', action = '', repoPath = '', repoName = '', message = '', detail = '', timestamp = null } = {},
  logsPath = LOGS_PATH
) {
  const nowMs = Date.now();
  if (lastPruneAt === 0 || nowMs - lastPruneAt > 60 * 60 * 1000) {
    pruneOldLogs(logsPath, nowMs);
  }

  let secrets = [];
  try {
    const creds = loadCredentials();
    if (creds.githubToken) {
      const user = creds.githubUsername || 'x-access-token';
      const b64 = Buffer.from(`${user}:${creds.githubToken}`, 'utf8').toString('base64');
      secrets = [creds.githubToken, b64];
    }
  } catch {
    // Ignore credential read errors while logging
  }

  const entry = {
    id: crypto.randomUUID(),
    timestamp: timestamp || new Date(nowMs).toISOString(),
    level: ['error', 'success', 'info', 'warning'].includes(level) ? level : 'info',
    action: String(action || ''),
    repoPath: String(repoPath || ''),
    repoName: String(repoName || (repoPath ? path.basename(repoPath) : '')),
    message: sanitizeSecrets(String(message || ''), secrets),
    detail: sanitizeSecrets(String(detail || ''), secrets),
  };

  try {
    fs.appendFileSync(logsPath, JSON.stringify(entry) + '\n', 'utf8');
  } catch {
    // Do not crash app on log write failure
  }
  return entry;
}

export function readLogs({ limit = 300, level = 'all' } = {}, logsPath = LOGS_PATH, nowMs = Date.now()) {
  pruneOldLogs(logsPath, nowMs);
  if (!fs.existsSync(logsPath)) return [];
  try {
    const raw = fs.readFileSync(logsPath, 'utf8');
    let entries = parseLines(raw);
    if (level && level !== 'all') {
      entries = entries.filter((e) => e.level === level);
    }
    entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const safeLimit = Math.min(Math.max(Number(limit) || 300, 1), 1000);
    return entries.slice(0, safeLimit);
  } catch {
    return [];
  }
}

export function clearLogs(logsPath = LOGS_PATH) {
  try {
    if (fs.existsSync(logsPath)) {
      fs.writeFileSync(logsPath, '', 'utf8');
    }
    return true;
  } catch {
    return false;
  }
}
