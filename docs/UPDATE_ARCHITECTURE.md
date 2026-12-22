# Update Architecture

## Configuration And Checking

In explicit `distributionMode: "unsigned-artifact"`, the update endpoint is disabled even if repository fields are populated. Development artifacts never generate manifests and cannot be consumed as in-app updates. Only explicit signed distribution may enable public metadata checks; native verified installation remains gated independently.

`desktop/config.json` centralizes public GitHub owner/repository, optional canonical metadata URL, stable channel, Windows identity/publisher and minimum OS. `desktop/version.json` centralizes the current version. Missing repository configuration produces an explicit unavailable state; no repository or token is invented. Release preparation/CI can derive the distribution repository from the configured Git origin/workflow repository.

`UpdateService` performs actual HTTPS metadata checks using React Native fetch when configured. `UpdateProvider` runs one startup check and exposes manual checks, retry and a session-only automatic-check preference. There are no polling loops or background timers. The compact Settings section shows current/latest version, short notes, release page, progress/cancellation contracts and installation gating. Download and installation never appear successful without a verified adapter result. The preference is not durable until a native non-secret settings adapter exists.

The accepted endpoint is the configured public repository's canonical `releases/latest/download/update-stable-x64.json`. Arbitrary endpoints and private-repository PATs are not accepted. GitHub redirects to HTTPS release-asset storage are expected. Native download implementations must validate redirects against the approved distribution transport, enforce HTTPS and bound response size. A private source repository requires an authenticated distribution backend or a separate public repository; the current workflow does not publish across repositories.

## Manifest

CI generates a versioned manifest and a stable alias only after successful signed-package generation. Fields: schema version, stable semantic version/channel, UTC publication date, x64 architecture, installer filename/URL/size, SHA-256, release-notes URL and short notes, minimum Windows version and APPX/MSIX packaging type. The parser enforces canonical filenames, exact configured repository/tag URLs, stable numeric semantic versions, expected architecture, bounded sizes/notes and checksum syntax. It never compares versions lexicographically, accepts a prerelease or offers a downgrade. Windows package format is `MAJOR.MINOR.PATCH.0` with bounded components.

Metadata is publicly visible only when the fully populated draft is published. SHA256SUMS includes the signed installer, dependency archive if present and both manifests. The app fetches metadata anonymously and contains no GitHub PAT. The GitHub latest-release marker is set conservatively against the latest visible stable version, while the client independently rejects downgrades.

## Required Native Security Boundary

`NativeUpdateAdapter` is a typed injection boundary, deliberately unavailable in this phase. React Native fetch can check metadata but this dependency set provides no reviewed filesystem/download/hash/WinTrust/package-install bridge. Therefore actual downloading and installer launch are disabled. No browser Blob API, shell invocation, unverified path or fake successful installation is substituted.

A production native adapter must:

- Download into private application-controlled staging with progress, cancellation, cleanup, size limits and safe redirect policy.
- Calculate and compare SHA-256 before installation.
- Verify trusted Windows package/code signing through Windows trust APIs, enforce the exact configured publisher and stable package identity, reject untrusted/self-signed/expired-without-valid-timestamp signatures, and validate certificate policy/revocation appropriately.
- Alternatively verify cryptographically signed update metadata against an embedded trusted verification key, with a reviewed rotation/revocation policy; SHA-256 alone is insufficient.
- Validate package architecture, minimum OS, inner manifest version/identity and a version strictly newer than the installed app, independent of untrusted JSON.
- Keep a verified native handle, not a UI-provided arbitrary executable path; reverify immediately before installation to prevent substitution/TOCTOU.
- Prompt for installation/restart, launch only through supported Windows deployment/installer APIs and request elevation only when genuinely needed. Never bypass SmartScreen, signature checks or sideload policy.
- Treat launch as requested, not as successful installation. Reconcile installed version after restart and preserve secure credentials/settings across upgrades.

The TypeScript service gates download/install on configuration plus adapter availability; the default adapter always refuses. Native implementation and runtime integration tests are genuine release blockers for in-app installation, not for manual download of correctly signed CI artifacts. Public metadata checking itself remains unverified on RNW until CI/runtime evidence is supplied.
