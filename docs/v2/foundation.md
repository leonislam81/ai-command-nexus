# Orvian 2 · Foundation

Baseline: f977ea352d2c0493f1d8c613f88103409bdeca7b. Target: Windows desktop. Phase 1 introduces a separately testable domain and a migration rehearsal. It does not change the visible interface, activate a provider or enable automatic migration.

## Start here

Use a separate Git worktree on orvian-v2. Keep its dependency and build directories separate from v1. Use Node 22.18 or newer and a stable Rust toolchain with the Windows Tauri build dependencies. Run the following in PowerShell from the repository root.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run test:foundation
node scripts/test-studio.mjs
npm.cmd run build
$env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'OrvianV2Build'
$env:CARGO_PROFILE_DEV_DEBUG = '0'
Set-Location src-tauri
cargo fmt -p orvian-core --check
cargo check --workspace --locked
cargo test --workspace --locked --no-fail-fast
```

The Windows configuration overlay selects com.orvian.desktop.preview. Keep that identifier distinct from the installed app and leave the existing cuedev callback registration with v1. A worktree alone does not isolate application data. Do not publish the preview config as the final release. Reconcile the release identity and upgrade behavior before merging v2 into main.

## Boundaries

| Component | Responsibility |
| --- | --- |
| src/v2/app | Public entry point, navigation vocabulary and exports. No startup effects. |
| src/v2/core | UI-safe contracts. No tokens, file paths, cookies or browser handles. |
| src/v2/providers | Require one explicitly selected, enabled platform. |
| src/v2/accounts | Distinct add, open and reconnect intents. Existing accounts are identified by UUID, never by alias. |
| src/v2/sessions | Accept only the current sequence, verified outcome and expected identity. Cancellation keeps the last active ID. |
| src-tauri/crates/orvian-core | Rust catalog, constraints, generated profile identifiers and read-only v1 import planning. |
| src-tauri/src | Existing Tauri host and legacy session engine. Keep legacy commands isolated until replaced. |

Phase 2 should design the empty dashboard, platform picker, login pending, canceled, verified, expired, unavailable and review states. Design keyboard and screen reader interactions for two same-name accounts. A successful add and an open must be visibly distinct. No native login is required for the prototype.

Phase 3 introduces the new shell, shared components, themes and settings. Phases 4–5 connect the catalog through a manager-only IPC adapter. Revalidate every provider, caller and account in Rust. Bind each request to a freshly allocated account or exact existing account. Load the WebView only from the backend-generated profile, verify login before switching and dispose of canceled profiles. UI state alone is never authorization. Add and switch are domain tests only at this stage.

## Storage and migration

The v1 SQLite store uses user_version 1. Account rows use providerId:uuid keys, with custom providers stored separately. The v2 catalog uses application_id 1330796082 and user_version 2. A dedicated catalog-v2.sqlite3 stores providers, accounts and profiles. A unique legacy provider and UUID pair prevents duplicates. Profile directories use new random UUIDs under profiles-v2. An alias is display text, never a path. Each account gets exactly one independent profile. Add folder membership, favorites and last-used data through future numbered schema changes.

To rehearse against v1 on Windows, run this from src-tauri. The example prints only counts, applies twice to an in-memory destination and writes no catalog to disk.

```powershell
cargo run --locked -p orvian-core --example preview -- "$env:APPDATA\com.aicommandnexus.app\accounts.db"
```

1. Open the source read-only and read both tables in one transaction. Reject unsupported versions and malformed keys. For a JSON-only installation, use the existing v1 JSON-to-SQLite converter on a private backup before rehearsal.
2. Keep only identity, alias, creation time, provider name and a sanitized HTTPS origin. Discard wildcard allowlists, query parameters, credentials and session state. Custom providers require review. Removed providers stay unavailable.
3. An explicit apply writes a single transaction to the separate catalog. A failed insert rolls back. Replaying the same snapshot preserves renamed records and profile IDs. Existing entries win on conflicts. This is a one-time import, not bidirectional sync.
4. Require fresh authentication in v2. Session cookies, tokens, notes, chats, proxies, settings and browser caches remain in v1. The catalog is metadata only and is not encrypted at rest. Before enabling persistent import, review alias privacy, secure storage and explicit consent.
5. Rollback during preview means reopening the original v1 executable and data directory. Never overwrite v1 with a v2 database. Retain the source until verified export, recovery and user acceptance.

## Legacy inventory and removal sequence

- src/main.ts currently combines app boot, account forms, provider defaults, chat routing, settings and DOM binding in roughly 30,000 lines. Introduce a new entry point in Phase 3. Avoid adding v2 handlers to that file.
- The generic Add action reads the current provider and quick launch may select the first existing account. Retire those paths only after explicit intent wiring is covered by UI tests.
- Remove sponsor, thanks, community, QR promotion, legacy settings and top-level account prompts from the new shell. Preserve LICENSE and NOTICE. Review references in build scripts, styles, commands and assets before removal.
- Retain the tested SQLite loader, profile isolation, provider navigation checks, lock, approval policy, CSP and signed update checks. The legacy custom-provider registry can append a wildcard. Never inherit that list into v2. Provider verification must precede any new navigation.
- Keep React and React DOM for the planned shell. No direct imports of @xyflow/react or @dagrejs/dagre were found in src during this audit. Check extensions and planned workflow tooling before pruning. pdfjs-dist is actively loaded for attachments. Retain the local account-session plugin pending mobile review.
- Legacy release automation publishes from main. Development stays on orvian-v2. Check CI branding, Android signing configuration, new identifiers and installer behavior before release.
