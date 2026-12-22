# Releases

## Authority And Preparation

`desktop/version.json` is authoritative. UI imports it; package and lock root versions are derived. CI generates `desktop/windows` and patches its package identity/version to `MAJOR.MINOR.PATCH.0`. The fourth field is always zero, and components must fit unsigned 16-bit Windows fields. The Git tag, UI, npm metadata, signed application, GitHub Release and both update manifests share the same stable semantic version.

Prepare and commit `desktop/package-lock.json` with the setup-only Lockfile stage before the initial push. Direct dependencies are exact pins; transitive reproducibility depends on this reviewed lockfile. Neither the agent nor `release.py` installs dependencies, builds, tests, signs or packages locally. CI uses `npm ci` and the RNW CLI installed by the lockfile.

## Signing Requirements

Signing requirements below apply only to `distributionMode: "signed"`. The current explicit `unsigned-artifact` development mode does not use signing secrets and never runs the publish job.

Before successful signed packaging, obtain a legitimate code-signing certificate whose chain is trusted by target Windows systems and the CI verification environment. Its subject must exactly match `desktop/config.json` `windowsPublisher`. Local `release.py` prepares and pushes the release commit/tag without requiring a publisher or local certificate. Signing prerequisites are enforced in GitHub Actions: without them packaging/publication fails closed. Pushing a tag does not mean a package was built or published. The stable package identity name is `windowsIdentityName`; changing either publisher or identity creates a different Windows application and breaks normal upgrades/credential continuity. Do not make up a publisher subject and assume trust.

This implementation supports a password-protected signing PFX supplied only to the protected Actions `release` environment. Set:

- `WINDOWS_SIGNING_PFX_BASE64`: base64 representation of the PFX, never committed.
- `WINDOWS_SIGNING_PASSWORD`: its password, never committed.

Use GitHub Settings > Environments > release > Secrets, or the commands below. Keep certificate files **outside** the repository. The password command prompts interactively; never put it on a command line.

```powershell
$Owner = 'YOUR_OWNER'
$Repository = 'YOUR_REPOSITORY'
gh api --method PUT "repos/$Owner/$Repository/environments/release"
$PfxBase64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\secure\YOUR_SIGNING_CERTIFICATE.pfx'))
$PfxBase64 | gh secret set WINDOWS_SIGNING_PFX_BASE64 --env release --repo "$Owner/$Repository"
Remove-Variable PfxBase64
gh secret set WINDOWS_SIGNING_PASSWORD --env release --repo "$Owner/$Repository"
```

The runner writes the PFX only under RUNNER_TEMP and deletes it in a finally block. The package is timestamped with SHA-256 and verified by SignTool `/pa`. No self-signed fallback is allowed. Public certificate subjects/fingerprints are not private keys. Many commercial EV/cloud/hardware-backed certificates cannot be exported as PFX; those require a provider-specific signing integration that is **not implemented**. Enterprise trust deployment also requires explicit trust-chain provisioning, not disabled verification.

## Manual Release Commands

Run from a cleanly understood main branch in the source root:

```powershell
python release.py --dry-run
python release.py
```

Alternatives:

```powershell
python release.py --patch
python release.py --minor
python release.py --major
python release.py --version 1.2.3
python release.py --message "feat(desktop): improve account switching"
```

The initial release is `0.1.0` and requires actual release-worthy content. Subsequent versions default to a patch increment of the latest published stable release; `--minor`, `--major` and explicit `--version` select a larger stable version. Generated version/changelog edits never justify a release. With no meaningful unreleased changes and no recovery, the normal run prints exactly `No changes detected. Release skipped.` and changes nothing. A clean tree with meaningful unreleased commits still releases.

Both dry-run and normal execution inspect remote refs and published release history without fetching. If remote objects/tags are unavailable locally, the script stops. Fetch manually before retrying:

```powershell
git fetch origin main --tags
python release.py --dry-run
python release.py
```

Dry-run changes no files, index, refs, commits or tags. It reports changed paths, latest published version, proposed version/message and whether release or recovery is required. Normal release preparation never moves an existing tag, downgrades metadata intentionally or accepts prereleases. Existing pending releases are recovered at the same version; a pushed tag awaiting publication does not create another release.

The script rejects behind/diverged main, partial staging, conflicts and active Git operations. It reviews paths and heuristic secret patterns in working files, the index and **every outgoing commit**, stages only validated explicit paths, synchronizes metadata/changelog and creates an annotated tag. Existing staged and unstaged source changes are considered release candidates; review the dry-run list and stage intent deliberately. Generated commit messages use changed paths and local diff analysis; no AI API or external source upload is involved. No scanner can prove a repository is secret-free. If credentials were ever committed, revoke them and resolve history through a separately reviewed procedure; this script never rewrites history.

Only atomic push is attempted. There is no force push, hard reset, automatic cleanup, conflict resolution, hook bypass or non-atomic fallback. Git hooks still run normally and can fail the commit. GitHub branch protections may intentionally reject the push; configure an authorized release policy rather than bypassing it in code.

## CI And Publication

CI triggers for relevant main pushes, main-targeted PRs and manual dispatch. It installs from the lockfile, typechecks and runs optional lint and unit tests without native generation. Native Release compilation is reserved for the independent tag workflow: validate exact tag/metadata and main ancestry, run checks, generate/build/package x64, sign/verify, checksum and create manifests, then upload an Actions artifact. Only the publish job has repository write permission. It creates/completes a **draft**, verifies all assets, then publishes the complete release. Build/package/sign failures publish nothing publicly; upload failures leave a recoverable draft. Existing assets are never overwritten. Release runs are not cancelled for newer commits/tags.

`windows-2022`, RN/RNW 0.76.0, community CLI 15.0.1, Node 22.14.0 and Windows SDK 10.0.22621.0 are compatibility assumptions pending actual CI. The generation command uses `init-windows --template old/uwp-cpp-app`; if this historical CLI/template or image workload is unavailable, CI must stop and a reviewed compatibility change is required. No generated native project is invented in source.

## Unsigned Development Artifacts

`desktop/config.json` explicitly selects `"distributionMode": "unsigned-artifact"` for the current development phase. Stable-tag runs or a manual Release workflow run on `main` compile/package x64 without a certificate. The unsigned step receives no signing secrets; there is no automatic fallback from a failed signed run. The native host retains a development publisher identity, which is not a trust assertion.

After a successful run, open Actions > Release > the run > Artifacts and download **unsigned-development-x64**. It contains the `SmartDNS-VERSION-x64-UNSIGNED.appx`/`.msix`, emitted dependency archive, checksums and `UNSIGNED-NOTICE.txt`. No GitHub Release, stable update alias or versioned update metadata is generated. In-app update checking and installation are disabled in this mode. SHA-256 detects artifact changes, not publisher authenticity.

Windows normally rejects unsigned APPX/MSIX installation. This artifact is for inspection and controlled development, not a promised installable end-user distribution. Developer Mode alone does not establish publisher trust. No script disables signature checks, sideload policy or other Windows security protections. To distribute an installable trusted package, explicitly change to `"distributionMode": "signed"`, configure the trusted publisher/signing secrets and run a new valid tagged release.

Once the workflow changes are committed on `main`, manual execution is available through GitHub Actions > Release > Run workflow > main, or:

```powershell
gh workflow run release.yml --repo LordDeveloper/smartdns --ref main
```

For a single command that validates/stages/commits/pushes source and requests this unsigned development build, use the explicit non-release path:

```powershell
python release.py --dev --dry-run
python release.py --dev
```

`--dev` preserves existing versions and all tags, including an unfinished signed release tag. It does not resume that release or generate a replacement tag/changelog. It requires unsigned-artifact mode, main, consistent versions, a lockfile, safe remote ancestry, reviewed source and no unrelated staging/conflicts. It scans outgoing history and rejects partially staged source. Only main is pushed, then `release.yml` is dispatched against main; no waiting/polling occurs. Local metadata files are not rewritten. Your explicit source edits to consistent metadata, if any, are committed as source, never synthesized as a new version.

`--dev --dry-run` makes no changes, commits, pushes or dispatches. If dispatch fails after a successful push, the source commit remains intact; rerun `--dev` to request the build again, without a duplicate commit or tag. A clean `--dev` invocation explicitly requests another build of main, unlike normal release mode's no-change skip. It never reports an artifact as a published release. A concurrent main update may change which commit a main-based manual run builds; inspect the run's recorded commit SHA.

Normal `python release.py` retains pending-release safety and still requires a clean tree to resume a release. Do not reset your work, move/delete the old tag or force-push to work around that guard. An old workflow run uses its old commit and cannot gain new source/workflow changes by simply rerunning it.

## Distribution Format

The UI-only release uses a signed x64 UWP APPX/MSIX-family package (`.appx` or `.msix`, depending on template output), plus a framework dependency ZIP when generated. Assets also include `SHA256SUMS.txt`, `update-VERSION-x64.json` and `update-stable-x64.json`. The checksum does not authenticate the publisher; signing verification is mandatory.

Install the framework dependencies and application through supported Windows App Installer/Add-AppxPackage tooling under your organization's sideload policy. A trusted signature is not a guarantee of silent installation. The future service-capable installer must be MSI or an appropriate signed EXE with service lifecycle, shortcuts, clean uninstall, upgrade and secure settings/credential migration. None of that service installer configuration is fabricated here. Only x64 is built; ARM64 remains a later target.

Expected URLs:

```text
https://github.com/YOUR_OWNER/YOUR_REPOSITORY/actions/workflows/release.yml
https://github.com/YOUR_OWNER/YOUR_REPOSITORY/releases/tag/v0.1.0
https://github.com/YOUR_OWNER/YOUR_REPOSITORY/releases/latest/download/update-stable-x64.json
```

## Recovery

- Failure before commit: source/index changes remain available for inspection. Resolve the exact issue and review/retry; nothing is auto-reverted.
- Commit succeeded but tag/push failed: leave the prepared commit unchanged, review main/tag state and rerun `python release.py` (or `--resume` to require recovery). Recovery is automatic for a valid prepared commit/annotated tag at the same HEAD. It requires a clean tree, consistent versions/changelog and real changes since the published release. It never moves an existing tag.
- Atomic push response was lost: `--resume` checks remote refs and reports already-pushed state without creating duplicate tags. This is not publication confirmation.
- CI failed after push: inspect the Actions run manually and rerun for transient/toolchain/secret issues. The script refuses to supersede a pending tag automatically; source fixes requiring a different tagged commit need a separately reviewed recovery decision. Never move an existing tag or silently replace a public release.
- Upload failed: rerun the failed publish job using the existing Actions artifact. Existing draft assets must be byte-identical; rebuilding timestamped packages may change bytes and will require manual review rather than replacement. Public releases are never overwritten.
- No automatic waiting, polling, deletion, history rewriting or forced recovery is performed.
