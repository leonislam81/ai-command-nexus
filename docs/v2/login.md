# Phase 5 Windows preview

## Chrome (default)

Add account → Use Chrome → ChatGPT opens the provider homepage in Chrome. Windows launches the installed Chrome executable with only the approved HTTPS URL. Chrome chooses the destination window and profile. This is a browser shortcut. It does not create a profile or import authentication into Orvian. Google and ChatGPT may have separate sign-in states.

## ChatGPT in a separate Orvian profile

Choose Add account, select Separate profile, select ChatGPT and sign in on the provider page. Leave the site window open and return to the manager. It checks every 4.5 seconds while login is pending. Choose Save profile after Verified appears. Save performs another check. Repeat with a second profile. Open a card or press Ctrl K and select the profile number.

An expired session opens its sign-in window. A mismatched identity or unavailable check blocks activation. If verification remains unavailable, check connectivity and the official sign-in page. Do not disable provider safeguards or supply cookies. A wrong identity cannot overwrite a saved binding. A new account needs a new profile.

## Sign-in redirects

ChatGPT can open one sign-in child window per local profile. Its WebView2 environment comes from the opener. A blank starting page is permitted for popup initialization. Navigation is restricted to the configured HTTPS hosts. The manager and nested popups remain out of scope. The login check runs only on the ChatGPT origin. External providers may still refuse embedded sign-in. Do not try to bypass those restrictions.

## Boundaries

* Every native window uses its own UUID directory. Profile metadata lives in schema 4. Reopening an older unbound ChatGPT profile binds the first accepted site identity, since phase 4 stored no online identity. Earlier preview builds cannot open schema 4.
* The page script runs only in the top frame on the configured HTTPS ChatGPT host. It requests the same-origin session resource already used by this project. Only a profile-specific digest of user.id or a status leaves the script. The Rust catalog accepts the first binding once, and compares subsequent digests before showing a saved signed-in workspace. The manager receives verdicts. The database does not store the provider response.
* This is a site-session check. It trusts the provider page, WebView2 runtime and local Windows account. It is not signed identity attestation. Site changes, challenges, redirects or network issues can prevent verification. An active profile is sampled once per minute. In-page identity changes between checks may be visible until detected.
* The remaining platforms use separate manual profiles. No automatic identity verification is claimed for those sites. The browser-only demo uses simulated data.
* The preview does not replace an installed release. Do not run multiple preview versions against the same Windows catalog.

## Checks

Run npm run build:v2, npm run test:foundation, npm run test:shell, node scripts/test-login.cjs and node scripts/test-studio.mjs. The login suite intercepts network traffic with local test responses. The desktop UI tests use an IPC test adapter. In src-tauri run cargo test --workspace --locked --features tauri/custom-protocol --no-fail-fast. Run the optional windows_profile_roundtrip check from accounts.md separately. It writes different disposable localStorage markers into two anonymous Gemini windows, switches A to B to A, verifies both markers and checks an anonymous ChatGPT profile does not pass verification.

For a signed-in acceptance test, have the owner sign in to two distinct accounts and check the account selector in each site window after switching. Never record the provider response, login codes, personal identifiers or cookies in test reports.
