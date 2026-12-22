# Architecture

## Native UI And Services

React Native Windows + TypeScript renders native controls with a compact Home/Peers/Settings sidebar, system/light/dark themes and virtualized lists. `App.tsx` composes account/session mocks and the real public update-check service. Screens consume workspace/service contracts, never datasets. No networking core, WebView, backend, bot or server agent is implemented.

`services/interfaces.ts` defines AccountService, AuthenticationService, SessionService, SubscriptionService, CredentialStorage, PeerService, NetworkService, SettingsService and CoreService. `services/updates.ts` defines UpdateService and a security-gated native adapter. React context/state suffices; no Zustand or other UI framework is needed. Strings/configuration/version are centralized.

## Account Authentication

Production flow: Telegram bot issues a short-lived one-time code; the client exchanges it over HTTPS for an account/session, retrieves active subscriptions, selects one and retrieves that subscription's peers. Authentication contracts never accept a WireGuard key or treat a public key as proof of account identity. A code is not a permanent password.

Backend requirements: enforce short expiry, single-use atomic consumption, replay protection, attempt limits, per-account/client/network rate limiting and backoff, account binding and safe code generation/storage. Store codes as protected verifier material rather than plaintext; avoid enumeration and secret-bearing logs, bind issued sessions to the validated account and implement revocation/refresh-token rotation/reuse detection. These controls belong on the server, not in a client format check. They are documented requirements, not claims about the mock.

The mock provides explicit single/multiple/empty/error fixtures with consumed-code tracking for the service lifetime. Session expiry is checked at protected operations and restoration/foreground activation, without timers. SessionService owns restoration/refresh/revocation abstraction; App returns to sign-in on expiry. Production session restoration must securely load credential references and refresh or invalidate through the backend. The current mock restores only within the same process and cannot restore after an application restart.

## Credentials And Subscriptions

Session access/refresh credentials and subscription WireGuard identities use purpose-tagged credential references. They are separate types and lifecycles. CredentialStorage's mock copies byte arrays into memory and clears them at sign-out; only empty non-secret mock slots are seeded. No real key, token, secret fixture, AsyncStorage or plaintext credential file exists. JavaScript memory clearing is not a strong production security guarantee.

Each subscription carries ID/name/status, nullable-until-provisioned WireGuard public key, private-key reference, creation/expiry dates, remaining days, allowance/used/remaining traffic and available/active peer counts. Real subscriptions must provision an actual WireGuard private/public key identity through an authenticated, authorized encrypted channel to a native boundary, validate the key pair using an established implementation and seal the private key with Windows DPAPI or equivalent. Never send the private key back as API authentication or expose it to logs, screenshots, debug tools or Git. Mock public keys remain null rather than fabricating cryptographic identities.

Subscription authorization must be enforced server-side for every operation. The initial UI manages only the selected subscription. Switching clears the actionable previous list and loads the new scope; pending mutations block switching. Peer service calls and list/operation identities always include subscription ID plus peer ID. Peer IDs deliberately repeat across mock subscriptions to exercise isolation. Activation state stays within its own subscription. DNS allocation uses disjoint third-octet blocks in the configured private /16; toggles never renumber peers. Changing the subnet remaps mock addresses globally without OS changes. Real allocators must persist allocations and detect host/LAN conflicts.

## Future Core Boundary

A separate Go Windows Service will own WireGuard userspace networking, per-peer independent routing/egress, DNS, SNI, QUIC policy, virtual addresses and real statistics. Native UI talks through authenticated, access-controlled Named Pipes with versioned messages and cancellation. No default internet route takeover is allowed. LAN reachability requires explicit routing/firewall/forwarding support or a reviewed LAN Alias fallback, not merely virtual subnet creation.

Real settings changes need atomic core transactions/reconciliation after partial failures; mock immediately resolving promises are not a production consistency protocol. Tray/startup/service, secure storage, clipboard writing and durable preferences still require verified native integration. Copy DNS currently provides manual native text selection, never a false copied-success claim.

## Distribution

Only Actions generates/builds native host files and packages. Central identity/version metadata, trusted signing, complete draft publication and update validation are described in RELEASE.md and UPDATE_ARCHITECTURE.md. A future MSI/signed EXE must add service installation and secure migration. No generated Visual Studio project files are invented in source.
