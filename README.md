# SmartDNS

A native Windows desktop UI built with React Native for Windows and TypeScript. The application uses Persian (fa-IR) and a right-to-left layout; all documentation and README files use English. Navigation contains Home, Peers and Settings. Authentication, peers, traffic and settings are currently simulated. No Windows Service, tunnel, DNS listener or routing implementation is provided.

## Authentication And Subscriptions

Account authentication is designed around short-lived, single-use Telegram login codes, never WireGuard private keys. In the preview, `123456` opens two subscriptions, `111111` opens one and `000000` opens an account without subscriptions. `999999` simulates expiry and `888888` simulates a connection error. Successfully consumed codes cannot be reused during the same application process. No real authentication request is sent.

Credentials remain in memory only. Production secure storage requires a native DPAPI implementation. Each subscription has separate peer state and DNS assignments. Public egress addresses are documentation examples; traffic rates and latency are not measurements. Subscription purchasing requires a valid Telegram bot URL in `desktop/config.json`.

## Using The Preview

- Home shows the selected subscription and active peers.
- Peers supports search, country/status filters, name/latency sorting and simulated activation. Lists are virtualized for large peer counts.
- Copy DNS opens a native text field. Select the address and press `Ctrl+C`; automatic clipboard writing is not implemented.
- Settings provides light, dark and system themes and simulated network preferences. Preferences reset on logout or restart.
- Changing the private `/16` subnet remaps mock DNS addresses. Toggling a peer does not renumber it. LAN access requires explicit routing or a supported fallback; neither is implemented.
- Update checks require a configured public GitHub distribution repository. Downloads and installation remain disabled until secure native adapters are implemented and verified. The UI never reports a fake successful installation.

## Application Language And Typography

Application strings are centralized in `desktop/src/localization/fa.ts`, with `index.ts` as the locale entry point. Native component ordering and right-aligned text implement RTL explicitly rather than assuming mobile `I18nManager` behavior also applies to Windows. Technical values use bidirectional isolates and retain Latin digits. Documentation, guides, changelogs and generated release documentation remain English.

Application text, technical text and inputs use **Vazirmatn** in both themes through shared typography in `desktop/src/localization/index.ts`. The four static TTF weights (400, 500, 600 and 700) and original SIL Open Font License are supplied in `desktop/assets/fonts/`; no installed font is required. CI registers them as UWP Content under `Assets/Fonts`, resolved through `ms-appx:///Assets/Fonts/#Vazirmatn`, and checks that the final installation package contains identical copies.

The font assets were supplied manually; the coding agent did not download them. Packaged-font resolution, Persian shaping, weight selection, RTL layout, bidirectional text, dialogs, keyboard navigation and display scaling still require verification on Windows. Current dependency pins do not establish runtime compatibility or production security. Only x64 is targeted.

## Manual Setup

The coding agent does not execute commands. The following commands are manual user actions only. Builds, tests and packaging run exclusively in GitHub Actions; do not use the legacy `setup-and-build.ps1` script for local builds.

Check prerequisites and prepare dependency lock metadata:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -Stage Check
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -Stage Lockfile
```

Review and commit the resulting `desktop/package-lock.json`. CI requires Python, the pinned Node.js version and Windows build tools on the runner. Native host projects are generated only in CI using RNW tooling; no handwritten native project files are provided.

## Releases

`desktop/version.json` is authoritative. Run the release script from a Git repository on `main`, with a GitHub remote named `origin`. Python 3.11+, Git and an appropriately authenticated GitHub CLI are required. Remote branch and tag history must already be available locally. The script stops on unavailable history rather than automatically fetching, merging or rewriting it.

```text
python release.py --dry-run
python release.py
```

Dry run inspects local and remote state and reports detected changes, the latest published stable version, the proposed version and commit message, and whether release or recovery is required. Without meaningful changes or unfinished release recovery, a normal run prints exactly this message and changes nothing:

```text
No changes detected. Release skipped.
```

Release-worthy changes include application source/configuration, dependencies, tests, release tooling, workflows, installers, documentation and bundled asset licenses. Generated outputs, caches, installed dependencies, local IDE/agent configuration, logs and credentials are excluded even when tracked. Generated version edits and generated `CHANGELOG.md` entries do not justify a release. Root version-only changes in package and lock metadata also do not justify one. Unrelated staged files stop release preparation. Partially staged release files must be reconciled manually; the script does not overwrite partial staging choices.

The first meaningful release is `v0.1.0`. Later releases default to a patch increment; `--minor`, `--major` and `--version` support larger stable releases. Meaningful committed changes since the latest published release are considered even with a clean working tree. A valid unpushed annotated tag or unfinished preparation commit at the current HEAD is resumed without generating another version. Inconsistent versions, unexpected HEAD changes, behind/diverged branches, unknown remote state and conflicting tags require manual resolution. A pushed tag awaiting publication does not create another release. Branch and tag pushes are atomic and never forced.

Ordinary CI runs lightweight checks. The Release workflow builds x64 for stable tags; explicit unsigned development mode also supports manual dispatch on main. Current `distributionMode: "unsigned-artifact"` produces only an Actions artifact named **unsigned-development-x64**, without signing secrets, public GitHub Releases or update metadata; in-app updates are disabled. Windows normally refuses installation of unsigned APPX/MSIX packages, so this is an inspection/development artifact, not a trusted installer. No Windows security checks are bypassed.

For the current unsigned development phase, use `python release.py --dev` to validate/stage/commit/push source and request the Actions build in one command. Use `python release.py --dev --dry-run` to preview without mutation. This path leaves existing release tags and versions unchanged and is safe to use while an earlier signed release tag is pending. It does not bypass normal release recovery checks or claim publication. If dispatch fails after push, retry `--dev`; no new tag/version is created.

For signed publication, explicitly select `distributionMode: "signed"`. Signing requires a trusted publisher certificate, the `WINDOWS_SIGNING_PFX_BASE64` and `WINDOWS_SIGNING_PASSWORD` secrets, and a matching `windowsPublisher`. Required artifacts, signatures, sizes and checksums are validated before the draft becomes public. Previously published public assets are never replaced or deleted. Missing/failed signing never falls back to unsigned publication. See `docs/RELEASE.md` for manual dispatch and pending-tag limitations.

## Verification Status

No commands, dependency installations, tests, typechecks, builds or runtime checks were executed by the coding agent. A reviewed lockfile and actual CI results are still required to verify builds. Persian rendering, packaged Vazirmatn font resolution, RTL behavior and installation must be checked on Windows with a signed package. Windows-controlled installer surfaces may follow the system language.

See `docs/GIT_SETUP.md` for exact Git setup commands, `docs/RELEASE.md` for signing/publication and recovery, `docs/UPDATE_ARCHITECTURE.md` for the native update security boundary, and `docs/ARCHITECTURE.md` and `docs/ROADMAP.md` for deferred work. The inherited RN/RNW 0.76.0 baseline, CLI `old/uwp-cpp-app` template, Node 22.14.0, Windows SDK 10.0.22621.0 and hosted runner workloads remain compatibility assumptions requiring actual CI verification, not a production support guarantee.
