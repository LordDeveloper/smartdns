# Git Setup

Run these commands yourself in Windows PowerShell. No local compilation/testing is part of setup. Install Git for Windows (including Git Credential Manager), Python 3.11+, Node.js 22.14.0 and GitHub CLI first. The release script uses authenticated GitHub CLI to inspect published releases. Never put tokens in a Git remote URL.

## Shared Prerequisites

```powershell
git --version
python --version
node --version
gh --version
gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git
git config --global init.defaultBranch main
```

Git Credential Manager can handle Git HTTPS authentication independently. The release script still requires an authenticated GitHub CLI session for release-history inspection. Do not paste tokens into URLs or committed files.

## New GitHub Repository

Start in the SmartDNS source root. Replace all placeholders. Create an **empty public repository**, without an auto-created README/license/gitignore, for direct anonymous update distribution. A private source repository needs a separate public distribution/backend before in-app updates can work.

```powershell
$Owner = 'YOUR_OWNER'
$Repository = 'YOUR_REPOSITORY'
git init -b main
git config user.name 'YOUR_NAME'
git config user.email 'YOUR_EMAIL@example.com'
gh repo create "$Owner/$Repository" --public
git remote add origin "https://github.com/$Owner/$Repository.git"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -Stage Lockfile
```

Before staging, edit `desktop/config.json`: configure your bot URL if known and set `windowsPublisher` to the exact public subject of your trusted signing certificate. Never copy its private key or PFX into the repository. Set up signing secrets and the `release` environment as described in RELEASE.md before tagging.

```powershell
git add -- AGENTS.md README.md CHANGELOG.md .gitignore release.py desktop scripts docs tests .github ui-reference.png
python release.py --scan-only
git diff --cached --stat
git diff --cached
git commit -m "feat: add SmartDNS native Windows preview"
git push -u origin main
```

Review the staged diff yourself; heuristic scanning cannot prove the absence of secrets. If `.git` already exists, do not reinitialize or blindly replace its remote. Inspect the existing repository and use the appropriate path below.

## Existing GitHub Repository

Do not attach an unrelated local history or force-push over the remote. Clone into a **new** directory outside the current source tree, then merge the SmartDNS source into that clone with your editor, preserving existing repository files.

```powershell
$Owner = 'YOUR_OWNER'
$Repository = 'YOUR_REPOSITORY'
git clone "https://github.com/$Owner/$Repository.git" SmartDNS-existing
Set-Location .\SmartDNS-existing
git switch main
git pull --ff-only origin main
git config user.name 'YOUR_NAME'
git config user.email 'YOUR_EMAIL@example.com'
git remote -v
```

This assumes the existing repository already has `main`. If it uses another default branch, deliberately migrate/create `main` through a reviewed change before using the release script. Resolve conflicts manually; never merge unrelated histories automatically.

After integrating the SmartDNS files and configuration:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -Stage Lockfile
git add -- AGENTS.md README.md CHANGELOG.md .gitignore release.py desktop scripts docs tests .github ui-reference.png
python release.py --scan-only
git diff --cached
git commit -m "feat: add SmartDNS account and distribution preview"
git push -u origin main
```

If a checked-out repository genuinely has no origin yet, add it explicitly with `git remote add origin "https://github.com/$Owner/$Repository.git"`; do not run that command when an origin is already configured. Existing remote changes must be integrated before releasing.

## First Release

After repository/signing setup and reviewing CI results:

```powershell
python release.py --dry-run
python release.py
```

No published release means `v0.1.0` only when actual product content exists; otherwise the default is a patch increment of the latest published stable release. With no meaningful changes, the script skips. It atomically pushes the release commit/tag, prints workflow/release URLs and exits without waiting. If remote history is unavailable locally, run `git fetch origin main --tags` manually and repeat the dry run. A push is not proof of publication.

## Repository Settings

- Enable Actions and permit the pinned checkout/setup-node/upload/download actions. Default workflow token permission should be read-only; only the publish job requests `contents: write`.
- Create the `release` environment with required reviewers and tag deployment restrictions as appropriate. Store `WINDOWS_SIGNING_PFX_BASE64` and `WINDOWS_SIGNING_PASSWORD` as environment secrets.
- Enable GitHub Releases. Anonymous app updates require public downloadable release assets; never embed a PAT in the app.
- Review branch/ruleset policy: `release.py` commits and pushes `main` directly. If required-PR rules prohibit this, use an explicitly authorized release actor/bypass policy or a separately reviewed PR-based release process. Do not disable protections silently.
- Allow annotated `v*` release tags from authorized maintainers. Release workflow validates exact stable versions and main ancestry. Tag workflows from forks cannot access signing secrets.
- Do not grant untrusted PR jobs signing secrets or write permissions. CI uses `pull_request`, never `pull_request_target` to build contributor code with privileges.
