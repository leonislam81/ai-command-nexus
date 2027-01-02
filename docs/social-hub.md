# Orvian 3 Social Hub preview

Open **Social** in the Windows preview. Choose **+ Add** on WhatsApp, WhatsApp Business or Telegram. Keep the suggested number or type a nickname and choose **Create and open**. A saved profile can exist before a phone is linked. If linking was interrupted, reopen that row.

- For WhatsApp and WhatsApp Business, use Linked devices in the matching phone app. Both profiles open WhatsApp Web. The label does not enforce which phone scans the QR.
- For Telegram, use Settings → Devices → Link Desktop Device.
- Use the dropdown above the dock to switch. **All accounts** returns to the dashboard. Pin frequent profiles or search by nickname. Leaving the dock keeps the browser open. Sign out on the service or unlink from the phone to revoke access.

Each profile uses its own Chrome user data directory keyed by a random ID under the preview's messaging workspace. The profile name is local metadata. Pinning and masking affect the dashboard only. A running window does not prove that an account is linked. These profiles share the current Windows user and are not a security boundary against other programs running as that user.

## Verification

Run npm run build:v2 and npm run test:shell for the UI with simulated IPC. Run cargo test --locked --workspace in src-tauri for the database and native adapter checks.

For a Windows test with installed Chrome and network access, set ORVIAN_TEST_DESKTOP=1 and ORVIAN_SOCIAL_TEST=1 for the test process and run cargo test --locked --bin ai-command-nexus desktop_live_resize -- --ignored --nocapture. Leave the disposable windows signed out. This checks titles, window ownership, size, and A → B → A switching for each service.

For signed-in acceptance, link two distinct accounts per service in the preview. Check the displayed identity on each side of A → B → A and after closing Chrome and reopening the preview. Confirm the correct conversation list is restored without sending any messages. Do not record identifiers, QR images or conversation content in logs.
