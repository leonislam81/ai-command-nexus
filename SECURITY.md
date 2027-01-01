# Security Policy

## Supported Versions

Security fixes are applied to the latest release on the `main` branch.

| Version | Supported |
| :--- | :---: |
| `1.x` | ✅ |
| `< 1.0.0` | ❌ |

## Security Defaults

- **Telemetry**: Disabled by default (`telemetry_enabled = false`).
- **Servers & Relays**: No hardcoded third-party sync or relay endpoints; unset by default.
- **PC Control**: Disabled by default (`enabled = false`, `allow_remote_control = false`, `approval_mode = AlwaysAsk`).
- **TLS Verification**: Always enabled for HTTPS requests and proxy subscriptions.
- **Sync Encryption**: AES-256-GCM with PBKDF2-HMAC-SHA256 (600,000 iterations).
- **Updates**: Pinned to `leonislam81/ai-command-nexus` GitHub Releases with mandatory SHA-256 verification.

## Reporting a Vulnerability

If you discover a security issue in **AI Command Nexus** (for example, credential leakage, WebView isolation bypass, or sync encryption flaws):

- **Do not** open a public GitHub issue with exploit details or session data.
- Please report privately via [GitHub Security Advisories](https://github.com/leonislam81/ai-command-nexus/security/advisories/new).

Include steps to reproduce and the affected platform/version.
