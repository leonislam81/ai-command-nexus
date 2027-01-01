<div align="center">

<img src="public/orvian.svg" alt="Orvian" width="96" />

# Orvian

### A hardened, local-first multi-AI account & orchestration workspace.

[![License](https://img.shields.io/github/license/leonislam81/ai-command-nexus)](LICENSE)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202%20%2B%20Rust-orange)](https://tauri.app)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Android-blue)
![Telemetry](https://img.shields.io/badge/telemetry-off%20by%20default-brightgreen)

**One secure desktop & mobile workspace for Muse, ChatGPT, Gemini, Claude, DeepSeek, Grok, Manus, Perplexity, and custom models — with isolated containers, group chat, manager AI, PC control, and end-to-end encrypted sync.**

[Report an issue](https://github.com/leonislam81/ai-command-nexus/issues) · [Security Policy](SECURITY.md) · [Attribution & Notice](NOTICE)

<sub>Apache-2.0 Licensed · Built with <strong>Tauri 2</strong>, <strong>Rust</strong>, and <strong>React</strong></sub>

</div>

---

## Prompt Studio

On desktop, open Home, choose a task and enter your material. Select English, বাংলা or Auto and an output format. Copy the prompt or review it in Broadcast before choosing recipients and sending. Studio drafts stay in memory until you clear them or quit.

## ✨ Features

- **∞ Multi-AI Account Hub** — Manage multiple accounts across Muse, ChatGPT, Gemini, Claude, DeepSeek, Grok, Manus, Perplexity, and custom OpenAI-compatible providers.
- **🗂️ Isolated Session Containers** — Every account runs in its own isolated storage container with category tags and per-account proxy routing.
- **💬 Group Chat & Manager AI** — Coordinate multiple AI accounts in one conversation with a built-in orchestration brain.
- **📡 Broadcast & Compare** — Send one prompt to multiple AI accounts and compare responses side by side.
- **🖥️ Least-Privilege PC Control** — Desktop automation defaults to **disabled** (`enabled: false`), **remote control disabled**, and **`AlwaysAsk` approval mode**.
- **🔄 Encrypted Cross-Device Sync** — Optional LAN, WebDAV, relay, and self-hosted sync encrypted with **AES-256-GCM** and **PBKDF2-HMAC-SHA256 (600,000 iterations)**.
- **🔒 Privacy & Local-First Security** — Zero telemetry by default, no hardcoded third-party servers, strict CSP, and mandatory SHA-256 verification on updates.

## 🛡️ Security Upgrades in Orvian

Compared to the upstream fork, Orvian includes:

1. **Zero Telemetry by Default**: `telemetry_enabled` defaults to `false` in Rust (`observability.rs`, `storage.rs`) and TypeScript (`src/main.ts`).
2. **No Hardcoded Upstream Servers**: Removed hardcoded `workers.dev` fallback URLs from `updater.rs`, `self_hosted_sync.rs`, `site_adapters.rs`, `sync_bundle.rs`, and `.env.example`.
3. **Eliminated Insecure TLS Bypass**: Removed the silent fallback to `danger_accept_invalid_certs(true)` when fetching proxy subscriptions in `singbox_sidecar.rs`.
4. **Hardened Sync Encryption**: Increased PBKDF2-HMAC-SHA256 iterations from `120,000` to `600,000` (while maintaining backwards-compatible decryption via envelope iteration metadata).
5. **Strict Tauri CSP**: Added `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, and tightened `object-src 'none'`.
6. **Hardened Cloudflare Relay Worker (`relay-worker/`)**: Added HSTS, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; enforced 16+ char tokens; disabled unauthenticated open slot writes unless `ALLOW_OPEN_SLOTS=true` is explicitly set; prevented `HEAD` slot enumeration; validated nonce format.
7. **Hardened Cloudflare Sync Server (`sync-server-cf/`)**: Replaced wildcard CORS `*` with env-configurable `ALLOWED_ORIGIN`; removed query-string bearer tokens (`?token=`); fixed UTF-8 byte length checks in `readJsonBody`; raised minimum password length to 10 characters; added strict CSP & security headers on `/admin`; fixed rate-limit bypass on `/v1/ping` map overflow.
8. **Mandatory Update Verification**: Installer and frontend hot-update downloads remain pinned to `leonislam81/ai-command-nexus` GitHub Releases with mandatory SHA-256 verification.

## 🔧 Optional Server Configuration

With nothing configured, Orvian operates strictly local-first and contacts no external sync, relay, or telemetry servers.

| Build-time env var | Purpose |
| :--- | :--- |
| `APP_SERVER_URL` | Your self-hosted sync server base URL (default: unset) |
| `APP_RELAY_URL` | Your encrypted relay worker WebSocket URL (default: unset) |
| `APP_UPDATE_MANIFEST_URL` | Release update manifest URL (defaults to this repo's Releases) |
| `APP_UPDATE_GITHUB_API_URL` | Releases API URL (defaults to this repo's Releases API) |
| `APP_RELEASES_PAGE_URL` | Releases page URL (defaults to this repo's Releases page) |
| `APP_PRO_PUBLIC_KEY_B64` | Optional Ed25519 public key for signed site-adapter configs |

## 🛠️ Build from Source

```bash
npm install
npm run build          # typecheck + icon generation + Vite production build
npm run tauri dev      # desktop dev (requires Rust toolchain)
npm run tauri build    # desktop release build (requires Rust toolchain)
```

Android builds use the Tauri Android toolchain (`npm run tauri android build`).

## 🙏 License & Attribution

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE) and [NOTICE](NOTICE).

Orvian is a security-hardened fork and rebrand of:
- [**Headquarter**](https://github.com/itsmebillah/headquarter) by itsmebillah / B-Tech · Billah Group
- [**Claude-Session-Manager**](https://github.com/Denialzz/claude-session-manager) by Denialzz

Many thanks to the original authors and contributors.
