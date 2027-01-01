# Phase 3 · Windows preview

Run npm run dev:v2 for the React shell. For the packaged frontend tests run npm run build:v2, npm run test:foundation and npm run test:shell with Chrome installed. The Windows preview overlay selects the v2 scripts. The default Vite mode still loads the original entry. Preview builds use their bundled assets to avoid loading an incompatible v1 hot bundle.

Only display preferences persist. The sample catalog uses random UUIDs and temporary display numbers. No real login, site navigation, data migration, credential storage or secure lock occurs. Custom sites remain disabled. Workspace and tool panels demonstrate account selection without sending prompts.

Replace the sample completion path with manager-only IPC before supporting actual accounts. Never accept the preview's verified status as authentication. Keep the sequence and identity checks for cancellations and stale results.
