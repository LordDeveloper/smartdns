AGENTS.md — SmartDNS
Mandatory execution policy
- Read this file before making changes. Follow it in all project directories.
- Work directly on source files using file read/write/edit tools only. Do not invoke shell, terminal, PowerShell, CMD, Bash, subprocesses, or background tasks.
- Never run installation, scaffolding, build, lint, test, format, Git, network, or diagnostic commands. Do not bypass this rule through another tool or script.
- Local scripts are setup-only: scripts/setup.ps1 and scripts/check-prerequisites.ps1. All compilation, tests, packaging and artifact generation run exclusively in GitHub Actions. Never execute any script yourself.
- If a command result is necessary, ask the user to run the relevant stage and return its output. Do not repeatedly wait, poll, or retry.
- Do not claim that a build or test passed without actual user-provided evidence.
Scope and efficiency
- Implement the requested phase only. Read relevant files once, avoid repeated scans, long plans, speculative refactors, and unnecessary dependencies.
- Prefer simple, maintainable TypeScript, reusable native components, and small focused modules.
- Preserve existing user changes. Do not commit, push, publish, or delete unrelated files.
- Keep final reports concise: changed files, manual commands, unverified items, blockers.
Architecture
- Windows desktop: React Native for Windows + TypeScript. No WebView, Electron, Tauri, Wails, HTML/CSS DOM, or browser-only components.
- Future networking core: Go Windows Service with local authenticated IPC via Named Pipes. Do not implement the networking core during the UI phase.
- Use typed service interfaces and mock implementations; never pretend mocks are real network operations.
- Keep subscription WireGuard private keys out of logs, fixtures, source control, and plaintext persistence. Future secure storage uses Windows DPAPI. Never send the private key to the API.
- Account authentication uses short-lived, single-use Telegram login codes exchanged over HTTPS, never WireGuard private keys. Backend must enforce expiry, account binding, attempt limits, rate limits, replay protection and secure code storage.
- Account sessions and subscription WireGuard identities are separate. Access/refresh tokens and keys use typed secure credential references; mock storage is memory-only. Never use AsyncStorage/plaintext for real credentials.
- Support multiple account subscriptions and switching inside existing navigation. Scope every peer operation and identity by subscription ID plus peer ID. Allocate noncolliding DNS addresses; only the selected subscription is managed by the UI.
- CI runs on main pushes, main pull requests and manual dispatch with read-only permissions. Tagged stable releases build x64, validate centralized versions, sign/package, checksum, generate metadata, then publish. Never publish partial public releases or cancel release jobs for newer commits.
- desktop/version.json is authoritative. release.py synchronizes derived versions, validates files, commits/tags and atomically pushes without force, history rewriting, polling or local builds. It is run only by the user.
- Updates use centrally configured public GitHub distribution, strict semantic versions and HTTPS. No PATs in the app. Downloads require SHA-256 validation plus trusted publisher signing or signed metadata. Never launch unverified files; disable unavailable native download/verification/install operations.
- Update checks must support startup/manual checks, errors/retry and user control. Keep the update UI compact in Settings. No fake successful installation.
- Each available product peer represents one server public egress IP. Local DNS addresses belong to a separate configurable virtual subnet. LAN reachability requires routing or a supported fallback; never claim it works automatically.
UI/UX
- Follow the approved minimal Windows Fluent-inspired reference. Three navigation items: Home, Peers, Settings.
- Use native controls, light/dark system theme, accessible contrast, keyboard navigation, compact spacing and simple icons.
- Avoid charts, decorative gradients, animations, large UI frameworks, and duplicate dashboard information unless requested.
- Use a virtualized peer list suitable for hundreds of entries. Provide search, status, DNS copy, activation and useful empty/error/loading states.
- Persian (fa-IR) is the application's primary and default language from design onward. Application screens, navigation, titles, buttons, labels, notifications, errors, authentication, subscriptions, settings, updates and supported installer surfaces must use natural, concise Persian. All documentation and README files, including user guides, AGENTS.md, changelogs and generated release documentation, must be English. Do not translate documentation into Persian.
- Centralize application-facing strings in desktop/src/localization/fa.ts with desktop/src/localization/index.ts as the locale entry point. No hardcoded translated strings in components and no heavyweight single-language localization framework. Identifiers, filenames, API contracts and commit messages remain English.
- Use full RTL layout with the navigation sidebar on the right, right-aligned Persian text, correct component/navigation/dialog ordering, spacing and directional icons. Use supported React Native for Windows capabilities; never assume mobile I18nManager behavior is identical on Windows. Verify Windows-specific rendering before claiming runtime compatibility.
- Keep IPv4/IPv6, DNS, WireGuard keys, login codes, URLs, versions, technical identifiers, endpoints, numeric traffic and latency LTR using isolated technical text where mixed with Persian. Use Latin digits everywhere, including Persian prose (for example 28, 12.4, 89 ms, 10.250.0.1 and v0.1.0).
- Use bundled Vazirmatn for every native Text and TextInput, including dialogs, both themes and technical text. Reuse typography in desktop/src/localization/index.ts through the shared theme styles; keep font families and weights centralized, with no installed-font dependency or explicit fallback families. Package all four static TTF weights (Regular 400, Medium 500, SemiBold 600, Bold 700) and their original SIL Open Font License from desktop/assets/fonts/ as native UWP Content under Assets/Fonts. Use the packaged XAML family URI, preserve Latin digits and RTL alignment, and verify rendering on Windows before claiming runtime compatibility. Future UI must use the shared typography, not hardcoded font families or weights. Never invent or download font assets through agent commands, or claim an absent font is bundled.
- Preserve the approved Persian application terminology centralized in desktop/src/localization/fa.ts for navigation, authentication, subscriptions, peers, DNS, traffic, service status and updates. Documentation describes these concepts in English.
Release policy (mandatory)
- The agent must never execute commands, release.py, Git, installs, builds or tests, nor wait for GitHub Actions. Only edit source, configuration, scripts and documentation. The user runs commands manually; compilation and release packaging run exclusively in GitHub Actions.
- release.py must inspect staged/unstaged changes, relevant untracked files, local/remote commits, latest published stable version tag and changes since that release BEFORE changing versions or CHANGELOG.md. Generated version changes and generated changelog entries never justify a release by themselves.
- Explicit release-worthy scope: application source/configuration, dependency manifests/locks, tests, release tooling, workflows, installers, README, docs and bundled asset licenses. Exclude build/generated outputs, caches, dependencies, temporary/log/OS files, credentials and local IDE/agent configuration, including tracked copies. Do not release an empty repository or solely local/ignored configuration changes.
- Clean with no meaningful unreleased changes and no recovery: print exactly "No changes detected. Release skipped.", succeed and modify nothing, commit/tag/push nothing, and trigger no Actions.
- Meaningful uncommitted changes: validate actual changed files, derive commit message from them, calculate version, synchronize metadata, update changelog, stage only validated files, commit, annotate tag and atomically push commit plus tag. Clean with meaningful unreleased commits must still release; create a preparation commit only when metadata/changelog require it.
- First release is v0.1.0 only with actual release-worthy content. Later releases increment the latest published version without counting generated version edits as changes.
- Recover an existing valid unpushed release tag or preparation commit without another version or duplicate tag. Validate annotation, intended commit, version consistency, ancestry and remote state before resuming. A pushed tag awaiting publication must not generate duplicate releases.
- Stop on a remote branch ahead/diverged, unavailable remote history, conflicting tags or unsafe recovery. Never force-push, rewrite history, overwrite remote changes, poll or build locally.
- --dry-run must report detected changes, latest release version, proposed version and commit message, whether release is required and whether recovery is required. It must not change any files/refs, create commits/tags or push; read-only remote inspection is allowed only when the user runs it.
- Release workflow triggers only for exact stable version tags, never ordinary pushes. Ordinary main pushes/PRs may run lightweight checks with relevant path filters and safe dependency caching. Full native Release compilation belongs exclusively to the release workflow; avoid duplicate native builds for branch and tag pushes.
- Never cancel active releases for newer commits/tags. Validate all required signed binaries/checksums/metadata before publishing a complete draft; no empty or partial public releases, premature update metadata or replacement/deletion of previously published artifacts.
Verification
- Perform source review only. Add useful tests as source files if appropriate, but do not execute them.
- Document any unresolved compatibility assumptions. Never invent package versions or generated native project files.
