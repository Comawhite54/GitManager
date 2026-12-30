import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  clearCredentials,
  getPublicCredentialsInfo,
  isPathAllowed,
  loadCredentials,
  saveCredentials,
} from '../config.js';
import { listDirectory } from '../fileExplorer.js';
import {
  addToGitignore,
  cloneRepo,
  commitRepo,
  fetchRepo,
  getCommitLog,
  getFileDiff,
  getRepoStatus,
  initRepo,
  pullRepo,
  pushRepo,
  sanitizeSecrets,
  setRemoteOrigin,
  stageFiles,
  syncRepo,
} from '../gitService.js';
import { RETENTION_MS, appendLog, clearLogs, readLogs } from '../logger.js';
import { scanRoots } from '../scanner.js';

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
}

describe('GitManager backend integration', () => {
  let tmpRoot;
  let bareRemote;
  let repoA;
  let repoB;
  let outOfGitDir;
  let credsFile;

  before(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gitmanager-test-'));
    const scanRoot = path.join(tmpRoot, 'projects');
    fs.mkdirSync(scanRoot, { recursive: true });

    bareRemote = path.join(tmpRoot, 'remote.git');
    fs.mkdirSync(bareRemote, { recursive: true });
    git(bareRemote, ['init', '--bare', '-b', 'main']);

    repoA = path.join(scanRoot, 'alpha-repo');
    git(scanRoot, ['clone', bareRemote, 'alpha-repo']);
    git(repoA, ['config', 'user.email', 'tester@example.com']);
    git(repoA, ['config', 'user.name', 'Test User']);
    fs.writeFileSync(path.join(repoA, '.gitignore'), 'ignored.log\n', 'utf8');
    fs.writeFileSync(path.join(repoA, 'README.md'), '# Alpha\nLine 2\n', 'utf8');
    fs.mkdirSync(path.join(repoA, 'src'), { recursive: true });
    fs.writeFileSync(path.join(repoA, 'src', 'index.js'), 'console.log("hi");\n', 'utf8');
    git(repoA, ['add', '.']);
    git(repoA, ['commit', '-m', 'Initial commit']);
    git(repoA, ['branch', '-M', 'main']);
    git(repoA, ['push', '-u', 'origin', 'main']);

    // Second clone to simulate remote updates
    repoB = path.join(tmpRoot, 'beta-clone');
    git(tmpRoot, ['clone', bareRemote, 'beta-clone']);
    git(repoB, ['config', 'user.email', 'other@example.com']);
    git(repoB, ['config', 'user.name', 'Other Dev']);

    // Out-of-git folder
    outOfGitDir = path.join(scanRoot, 'notes-no-git');
    fs.mkdirSync(outOfGitDir, { recursive: true });
    fs.writeFileSync(path.join(outOfGitDir, 'todo.txt'), 'buy milk\n', 'utf8');

    credsFile = path.join(tmpRoot, 'credentials.json');
  });

  after(() => {
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('validates allowed paths safely against configured roots', () => {
    const cfg = { roots: [path.join(tmpRoot, 'projects')] };
    assert.equal(isPathAllowed(repoA, cfg), true);
    assert.equal(isPathAllowed(outOfGitDir, cfg), true);
    assert.equal(isPathAllowed(path.join(tmpRoot, 'projects2', 'evil'), cfg), false);
    assert.equal(isPathAllowed(path.join(tmpRoot, 'other'), cfg), false);
  });

  it('saves, masks, loads, and clears credentials without leaking raw token', () => {
    const fakeToken = 'ghp_1234567890abcdefXYZ9';
    const savedInfo = saveCredentials({ githubUsername: 'alice', githubToken: fakeToken }, credsFile);
    assert.equal(savedInfo.hasToken, true);
    assert.equal(savedInfo.githubUsername, 'alice');
    assert.ok(!savedInfo.tokenPreview.includes(fakeToken));
    assert.equal('githubToken' in savedInfo, false);

    const loaded = loadCredentials(credsFile);
    assert.equal(loaded.githubToken, fakeToken);

    const pub = getPublicCredentialsInfo(credsFile);
    assert.equal(pub.hasToken, true);
    assert.ok(!JSON.stringify(pub).includes(fakeToken));

    const redacted = sanitizeSecrets(`fatal: auth failed with ${fakeToken}`, [fakeToken]);
    assert.ok(!redacted.includes(fakeToken));
    assert.ok(redacted.includes('***'));

    const cleared = clearCredentials(credsFile);
    assert.equal(cleared.hasToken, false);
  });

  it('scans roots and distinguishes git repos from out-of-git folders', async () => {
    const cfg = {
      roots: [path.join(tmpRoot, 'projects')],
      maxDepth: 3,
      ignoreDirs: ['node_modules', '.git'],
      syncHistory: {},
    };
    const scan = await scanRoots(cfg);
    assert.equal(scan.summary.totalRepos, 1);
    assert.equal(scan.summary.equalCount, 1);
    assert.equal(scan.summary.notEqualCount, 0);
    assert.equal(scan.summary.outOfGitCount, 1);
    assert.equal(scan.repos[0].name, 'alpha-repo');
    assert.equal(scan.repos[0].isEqual, true);
    assert.equal(scan.repos[0].lastCommit.author, 'Test User');
    assert.equal(scan.outOfGitFolders[0].name, 'notes-no-git');
  });

  it('annotates file explorer entries with synced, modified, untracked, ignored, and out_of_git', async () => {
    fs.writeFileSync(path.join(repoA, 'README.md'), '# Alpha\nModified line\n', 'utf8');
    fs.writeFileSync(path.join(repoA, 'scratch.txt'), 'untracked content\n', 'utf8');
    fs.writeFileSync(path.join(repoA, 'ignored.log'), 'debug\n', 'utf8');

    const repoListing = await listDirectory(repoA, '', true);
    const byName = Object.fromEntries(repoListing.entries.map((e) => [e.name, e.status]));
    assert.equal(byName['README.md'], 'modified');
    assert.equal(byName['scratch.txt'], 'untracked');
    assert.equal(byName['ignored.log'], 'ignored');
    assert.equal(byName['src'], 'synced');

    // Tracked folder containing an untracked file -> synced_with_untracked
    // Purely untracked folder -> untracked
    const tempUntrackedInSrc = path.join(repoA, 'src', 'temp-untracked.txt');
    const extraUntrackedDir = path.join(repoA, 'extra-folder');
    fs.writeFileSync(tempUntrackedInSrc, 'temp\n', 'utf8');
    fs.mkdirSync(extraUntrackedDir, { recursive: true });
    fs.writeFileSync(path.join(extraUntrackedDir, 'a.txt'), 'new\n', 'utf8');

    const mixedListing = await listDirectory(repoA, '', true);
    const mixedByName = Object.fromEntries(mixedListing.entries.map((e) => [e.name, e.status]));
    assert.equal(mixedByName['src'], 'synced_with_untracked');
    assert.equal(mixedByName['extra-folder'], 'untracked');

    fs.rmSync(tempUntrackedInSrc, { force: true });
    fs.rmSync(extraUntrackedDir, { recursive: true, force: true });

    const nonGitListing = await listDirectory(outOfGitDir, '', false);
    assert.equal(nonGitListing.entries[0].name, 'todo.txt');
    assert.equal(nonGitListing.entries[0].status, 'out_of_git');

    const status = await getRepoStatus(repoA);
    assert.equal(status.isEqual, false);
    assert.ok(status.reasons.includes('modified'));
  });

  it('classifies synced repo with only untracked files as untracked_only', async () => {
    const cleanRepoDir = path.join(tmpRoot, 'projects', 'untracked-only-check');
    git(path.join(tmpRoot, 'projects'), ['clone', bareRemote, 'untracked-only-check']);
    fs.writeFileSync(path.join(cleanRepoDir, 'local-only.txt'), 'temp\n', 'utf8');

    const status = await getRepoStatus(cleanRepoDir);
    assert.equal(status.isEqual, false);
    assert.equal(status.isTrackedEqual, true);
    assert.equal(status.isUntrackedOnly, true);
    assert.equal(status.statusLabel, 'untracked_only');
    assert.ok(status.reasons.includes('untracked'));
    assert.ok(!status.reasons.includes('modified'));

    const scan = await scanRoots({
      roots: [path.join(tmpRoot, 'projects')],
      maxDepth: 3,
      ignoreDirs: ['node_modules', '.git'],
      syncHistory: {},
    });
    assert.equal(scan.summary.untrackedOnlyCount, 1);
    const entry = scan.repos.find((r) => r.name === 'untracked-only-check');
    assert.equal(entry.statusLabel, 'untracked_only');
    assert.equal(entry.isUntrackedOnly, true);

    fs.rmSync(cleanRepoDir, { recursive: true, force: true });
  });

  it('supports diff, stage, commit, push, fetch, pull, and sync lifecycle', async () => {
    // Diff modified file
    const modDiff = await getFileDiff(repoA, 'README.md', false);
    assert.ok(modDiff.diff.includes('+Modified line'));

    // Diff untracked file
    const untrackedDiff = await getFileDiff(repoA, 'scratch.txt', false);
    assert.equal(untrackedDiff.isUntracked, true);
    assert.ok(untrackedDiff.diff.includes('+untracked content'));

    // Stage and commit
    await stageFiles(repoA, ['README.md', 'scratch.txt']);
    await commitRepo(repoA, 'Update readme and add scratch');

    const aheadStatus = await getRepoStatus(repoA);
    assert.equal(aheadStatus.isEqual, false);
    assert.equal(aheadStatus.ahead, 1);
    assert.ok(aheadStatus.reasons.includes('ahead'));

    // Push -> equal again
    await pushRepo(repoA);
    const pushedStatus = await getRepoStatus(repoA);
    assert.equal(pushedStatus.isEqual, true);
    assert.equal(pushedStatus.ahead, 0);

    // Remote advances via repoB
    git(repoB, ['pull']);
    fs.writeFileSync(path.join(repoB, 'remote.txt'), 'from remote\n', 'utf8');
    git(repoB, ['add', 'remote.txt']);
    git(repoB, ['commit', '-m', 'Remote commit']);
    git(repoB, ['push']);

    // Fetch -> behind
    await fetchRepo(repoA);
    const behindStatus = await getRepoStatus(repoA);
    assert.equal(behindStatus.isEqual, false);
    assert.equal(behindStatus.behind, 1);
    assert.ok(behindStatus.reasons.includes('behind'));

    // Pull -> equal again
    await pullRepo(repoA);
    const afterPull = await getRepoStatus(repoA);
    assert.equal(afterPull.isEqual, true);
    assert.equal(afterPull.behind, 0);
    assert.equal(afterPull.lastCommit.author, 'Other Dev');

    // Commit history check
    const log = await getCommitLog(repoA, 10);
    assert.equal(log.length, 3);
    assert.equal(log[0].author, 'Other Dev');

    // Sync roundtrip
    await syncRepo(repoA);
    const finalStatus = await getRepoStatus(repoA);
    assert.equal(finalStatus.isEqual, true);
  });

  it('clones a repository into a target folder and attaches remote origin', async () => {
    const scanRoot = path.join(tmpRoot, 'projects');
    const cloned = await cloneRepo(scanRoot, bareRemote, 'cloned-project');
    assert.equal(cloned.ok, true);
    assert.equal(cloned.name, 'cloned-project');
    assert.ok(fs.existsSync(path.join(cloned.path, '.git')));

    const scan = await scanRoots({
      roots: [scanRoot],
      maxDepth: 3,
      ignoreDirs: ['node_modules', '.git'],
      syncHistory: {},
    });
    assert.ok(scan.repos.some((r) => r.name === 'cloned-project'));

    // Test setRemoteOrigin on a freshly initialized repo
    const freshDir = path.join(tmpRoot, 'fresh-init');
    fs.mkdirSync(freshDir, { recursive: true });
    await initRepo(freshDir);
    const added = await setRemoteOrigin(freshDir, 'octocat/hello-world');
    assert.equal(added.remoteUrl, 'https://github.com/octocat/hello-world.git');
    const status1 = await getRepoStatus(freshDir);
    assert.equal(status1.remoteUrl, 'https://github.com/octocat/hello-world.git');

    const updated = await setRemoteOrigin(freshDir, 'https://github.com/octocat/spoon-knife.git');
    assert.equal(updated.remoteUrl, 'https://github.com/octocat/spoon-knife.git');
    const status2 = await getRepoStatus(freshDir);
    assert.equal(status2.remoteUrl, 'https://github.com/octocat/spoon-knife.git');
  });

  it('persists activity logs with 30-day retention pruning and clear support', () => {
    const testLogPath = path.join(tmpRoot, 'test-logs.jsonl');
    const now = Date.now();
    const thirtyOneDaysAgo = new Date(now - RETENTION_MS - 24 * 60 * 60 * 1000).toISOString();
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();

    appendLog(
      { level: 'error', action: 'commit', repoName: 'old-repo', message: 'Expired error', timestamp: thirtyOneDaysAgo },
      testLogPath
    );
    appendLog(
      { level: 'success', action: 'push', repoName: 'new-repo', message: 'Recent push', timestamp: oneHourAgo },
      testLogPath
    );
    appendLog(
      { level: 'error', action: 'commit', repoName: 'new-repo', message: 'Recent error', detail: 'Author identity unknown' },
      testLogPath
    );

    const all = readLogs({ limit: 50, level: 'all' }, testLogPath, now);
    assert.equal(all.length, 2);
    assert.ok(all.every((e) => e.repoName === 'new-repo'));

    const errorsOnly = readLogs({ limit: 50, level: 'error' }, testLogPath, now);
    assert.equal(errorsOnly.length, 1);
    assert.equal(errorsOnly[0].message, 'Recent error');

    clearLogs(testLogPath);
    assert.equal(readLogs({}, testLogPath, now).length, 0);
  });

  it('adds untracked items to .gitignore without duplicating entries', async () => {
    const tempDir = path.join(repoA, '_TempIgnoreTest');
    fs.mkdirSync(tempDir, { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'tmp.dat'), '123\n', 'utf8');

    const first = await addToGitignore(repoA, '_TempIgnoreTest', true);
    assert.equal(first.ok, true);
    assert.equal(first.pattern, '_TempIgnoreTest/');
    assert.equal(first.added, true);

    const second = await addToGitignore(repoA, '_TempIgnoreTest', true);
    assert.equal(second.ok, true);
    assert.equal(second.added, false);

    const listing = await listDirectory(repoA, '', true);
    const entry = listing.entries.find((e) => e.name === '_TempIgnoreTest');
    assert.equal(entry.status, 'ignored');

    fs.rmSync(tempDir, { recursive: true, force: true });
  });
});
