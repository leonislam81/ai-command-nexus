# AI Command Nexus Agent Rules

- Before every push, run `npm run build` (and `cargo check` in `src-tauri/` when Rust toolchain is available) and only push when checks pass.
- Keep telemetry disabled by default (`telemetry_enabled = false`) and never add hardcoded server URLs, API keys, or secrets.
- Never weaken TLS verification, CSP rules, SHA-256 update verification, or desktop-control approval defaults.
