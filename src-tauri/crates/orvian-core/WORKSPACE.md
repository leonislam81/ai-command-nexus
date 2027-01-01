# Orvian 3 workspace foundation

The desktop host opens one Hub per application under a trusted local data root. Only workspace and profile metadata and the last regular selection persist. Keep the v2 catalog untouched. Import existing accounts only through a separately tested migration.

Use create, add and list to populate the sidebar. Group by Service and show pinned profiles first. Archive hides a profile without deleting browser data. An alias is display text only. A persistent path is a reserved namespace for a future adapter. Never create a profile from a frontend-supplied path.

Use select or private before mounting a surface. Every switch issues a new ticket. Require a matching ticket before rendering any callback or updating status. Ready describes a surface and does not prove authentication. The host must close or hide the prior surface. Ephemeral IDs require genuine disposable storage in the adapter. Reject private launch if isolation cannot be guaranteed. Never copy browser credentials.

Phase 01 carryover includes QR linking, actual multi-account switching, privacy cleanup and browser resizing tests. Core tests validate metadata and callback routing only. Separate tickets per pane are needed before split view.

Run cargo test --locked -p orvian-core from src-tauri.
