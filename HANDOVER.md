# GitManager — PC Reset & Handover Guide

This guide covers everything you need to **back up before resetting your PC** and **restore quickly on a fresh Windows setup** using **GitManager**.

- **App Location:** `D:\Projects\Git\Personal\GitManager`
- **GitHub Repository:** `https://github.com/comawhite54/GitManager.git`
- **Local URL:** `http://127.0.0.1:3456` (localhost only)
- **Launcher:** `D:\Projects\Git\Personal\GitManager\launcher.bat`

---

## 1. Pre-Reset Checklist (Before Wiping Your PC)

### A. Verify All Git Repositories Are Pushed
1. Open GitManager via `launcher.bat`.
2. Click **Fetch All** in the top bar (read-only check against GitHub).
3. Check the status pills:
   - **Equal (Green):** Fully synced with GitHub — safe.
   - **+Untracked (Teal):** All tracked files match GitHub, but untracked local files exist. Review them in **Changes & Commit** — either commit/push them or back them up manually.
   - **Not Equal (Orange / Red):** You have uncommitted changes, unpushed commits (`↑`), or conflicts. Commit & push (or back up) before resetting.

### B. Check **Out of Git** Folders
Click the **Out of Git** filter pill in GitManager. Nothing listed there is backed up on GitHub — either publish it using **Initialize Git Repository → Commit → Publish to GitHub**, or copy it to external storage/cloud.

### C. Back Up `.gitignore`d Local Files (Not on GitHub!)
Git intentionally skips ignored files. In GitManager, open each important repo → **File Explorer** tab → click **Show Ignored** to inspect what only exists locally.

Common local-only files to save externally:
- **GitManager itself:**
  - `config.json` (your root folders, scan depth, ignore rules, sync history)
  - `credentials.json` *(if you saved a GitHub Personal Access Token — or simply regenerate a new token after reset)*
  - `logs.jsonl` *(optional — 30-day activity & error log)*
- **Other projects (examples):**
  - `config.local.json`, `last.local.json`, `.env`
  - `.claude/` folders
  - `packages/` installers or large binaries (e.g., inside `WindowsPreinstall`)

### D. Commit & Push GitManager Itself
Open **GitManager** inside GitManager → **Changes & Commit** → stage all changes (including this `HANDOVER.md`) → **Commit** → **Push** to `https://github.com/comawhite54/GitManager.git`.

---

## 2. Fresh PC Restore Guide (Step-by-Step)

### Step 1: Install Prerequisites
1. **Git for Windows** — https://git-scm.com/download/win
   - Keep **Git Credential Manager** enabled (allows HTTPS Push/Pull/Clone without needing an API key).
2. **Node.js 18+ LTS** — https://nodejs.org/

### Step 2: Clone GitManager
Open PowerShell and run:
```powershell
mkdir D:\Projects\Git\Personal -Force
cd D:\Projects\Git\Personal
git clone https://github.com/comawhite54/GitManager.git
```

*(If you also want to restore `config.json`, copy your backed-up `config.json` into `D:\Projects\Git\Personal\GitManager\` now.)*

### Step 3: Launch GitManager
Double-click:
```text
D:\Projects\Git\Personal\GitManager\launcher.bat
```
On first run, `launcher.bat` automatically:
- Checks that `node` and `git` are installed
- Runs `npm install` (backend) and `npm --prefix client install` (frontend)
- Builds the React/Vite UI into `client\dist` *(and automatically rebuilds whenever files in `client\src` change)*
- Starts the server on `http://127.0.0.1:3456` and opens your browser

### Step 4: Configure Settings Inside GitManager
1. **Root Folders (`Settings → Root Folders`):**
   - Ensure `D:\Projects` (or whichever folders you use) is added.
2. **Git Commit Identity (`Settings → GitHub Account & Token`):**
   - Enter your **Author Name** and **Author Email** and click **Save Identity**.
   - *(Equivalent CLI commands:)*
     ```powershell
     git config --global user.name "Your Name"
     git config --global user.email "you@example.com"
     ```
3. **GitHub Username & Optional Token (`Settings → GitHub Account & Token`):**
   - Enter your GitHub username (`comawhite54`) and click **Save**. This pre-fills all direct GitHub links when cloning and publishing.
   - **Token / API Key is optional.** Add a GitHub Personal Access Token (`repo` scope) only if you want in-app repo browsing in **Import Repo** and 1-click repo creation in **Publish to GitHub**.

### Step 5: Re-Import Your Other Repositories
In GitManager, click the **`+`** button next to any folder in the left sidebar (e.g., `D:\Projects\Git\Personal` or `D:\Projects\Git\Datatechnic`) — or **Import Repo** in the top bar — to clone your repos back from GitHub.

Recent repositories tracked before reset:
- `D:\Projects\Git\Personal\GitManager`
- `D:\Projects\Git\Personal\WindowsAppPreinstaller` *(also previously cloned as `WindowsPreinstall`)*
- `D:\Projects\Git\Personal\TransferClaude`
- `D:\Projects\Git\Personal\TransferAntigravity`
- `D:\Projects\Git\Personal\BackupTools`
- `D:\Projects\Git\Datatechnic\Csv-analyser-v2-webdb`

### Step 6: Restore Local-Only / Ignored Files
Copy back any saved `.env`, `config.local.json`, `last.local.json`, `.claude/`, or `packages/` files into their respective project folders.

---

## 3. Quick Reference

### Project Structure
```text
GitManager/
├── launcher.bat              # Double-click launcher (auto-setup, auto-rebuild, opens browser)
├── package.json              # Backend dependencies & scripts
├── config.json               # Local config (git-ignored)
├── credentials.json          # Local GitHub token (git-ignored, never exposed in plaintext)
├── logs.jsonl                # 30-day activity & error log (git-ignored)
├── HANDOVER.md               # This document
├── server/
│   ├── index.js              # Express API + static UI server (127.0.0.1:3456)
│   ├── config.js             # Config, root path safety validation, credentials masking
│   ├── gitService.js         # Safe git CLI wrapper (status, diff, log, fetch/pull/push/sync/clone/publish)
│   ├── scanner.js            # Recursive folder & repo discovery
│   ├── fileExplorer.js       # Per-file Git status mapping
│   ├── logger.js             # Persistent JSONL logger with 30-day auto-pruning
│   └── test/gitManager.test.js
└── client/                   # React 18 + Vite frontend (built to client/dist)
```

### Status Colors
| Color / Badge | Meaning |
| --- | --- |
| **Green — `Equal`** | Clean locally & matches your last fetched remote |
| **Dashed Green — `Local Clean`** | Clean locally, but `Fetch` hasn't been run yet |
| **Teal — `Equal (+N untracked)`** | All tracked files match remote; only untracked local file(s) exist |
| **Orange — `Not Equal`** | Tracked file modifications, unpushed commits (`↑`), or behind remote (`↓`) |
| **Red — `Conflict` / `Diverged` / `Error`** | Merge conflict, diverged history, or Git error |
| **Purple — `Out of Git`** | Folder or file is not tracked by Git |
| **Gray — `Local Only` / `Ignored`** | Git repo with no remote URL, or `.gitignore`d file |

### Developer Commands
Run from `D:\Projects\Git\Personal\GitManager`:
```powershell
npm run setup   # Install backend + frontend deps and build UI
npm run build   # Rebuild client/dist
npm test        # Run backend integration test suite
npm start       # Start server without opening browser
```

### Common Troubleshooting
| Symptom | Cause & Fix |
| --- | --- |
| `Cannot PUT /api/git-identity` (or similar HTML 404) | An older GitManager server window is still running on port `3456`. Close it (`Ctrl+C`) and re-run `launcher.bat`. |
| `Commit failed: Author identity unknown` | Set your Git name & email in **Settings → GitHub Account & Token → Git Commit Identity** and click **Save Identity**. |
| `PUSH failed: src refspec HEAD does not match any` | The repo has no commits yet. Go to **Changes & Commit → `+ Stage All` → Commit**, then click **Push**. |
| `SYNC failed: no tracking information for the current branch` | First-time push on a newly connected repo. Click **Push** once to set upstream tracking (handled automatically after restarting with latest `gitService.js`). |
| Error toast disappeared or need full error history | Error toasts stay open until dismissed (`×`) and include a **Copy** button. Click **Logs** in the top bar for the full 30-day history (`logs.jsonl`). |
| `npm` blocked in PowerShell (`running scripts is disabled`) | Use `npm.cmd` instead of `npm` (e.g., `npm.cmd test`, `npm.cmd run build`). |
