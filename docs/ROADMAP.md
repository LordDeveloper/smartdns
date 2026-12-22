# Roadmap

## Current Source Phase

Native Home/Peers/Settings, Telegram-code mock login, account/session contracts, secure-storage references, subscription switching and isolated peer allocation are implemented as source. CI/release workflows, centralized version/release preparation and public metadata checking/update UI are configured. No compilation, tests, signing, packaging or runtime results have been verified.

## Secure Native Integration

- DPAPI-backed session/WireGuard credential storage, secure provisioning and real refresh/revocation.
- Reviewed native download, SHA-256, trusted-publisher verification and Windows deployment bridge before enabling update installation.
- Durable non-secret preferences, native clipboard writing, startup/tray integration and accessibility/runtime verification.

## Networking Core

- Independent Go Windows Service and authenticated access-controlled Named Pipe IPC.
- WireGuard userspace networking and independent peer routing without changing the default internet route.
- Persistent virtual DNS subnet allocation, conflict handling, LAN routing or supported LAN Alias fallback.
- Local DNS engine/domain rules, SNI proxy, QUIC handling and actual per-peer traffic/latency reporting.
- Safe transactional network settings and failure recovery.

## Commercial Control Plane

- Central API enforcing account/subscription authorization, secure one-time-code exchange, expiry/single-use/replay/rate/attempt controls and session rotation.
- Telegram purchase/subscription bot and desktop login-code issuance; account login remains independent of subscription WireGuard keys.
- Server agent managing one product peer per public egress IPv4, subscription policy and usage accounting.

## Production Distribution

- Verify and update the historical pinned RNW/toolchain baseline, hosted-runner compatibility, native generation and signed APPX/MSIX packaging in CI.
- Add cloud/hardware-backed signing provider integration when required by the certificate issuer.
- MSI or appropriate signed EXE supporting Windows Service install/upgrade/uninstall, shortcuts and secure settings/credential preservation.
- Public distribution backend/repository integration for private source repositories.
- ARM64 validation, performance, security and accessibility audits.

Networking, backend, bot, agent, DPAPI, service installer and secure native update execution remain roadmap items, not simulated production capabilities.
