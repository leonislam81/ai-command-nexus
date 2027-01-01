# Orvian Windows · Chrome identity preview

This supersedes the ChatGPT browser shortcut in login.md. Choose Add account → Use Chrome → ChatGPT. The Windows app listens only on an ephemeral loopback port and launches the OpenAI authorization page in Chrome. Choose Continue with Google if offered and needed, then review the requested permissions. Return to Orvian after approval. The listener expires after four minutes.

The identity-only flow follows https://developers.openai.com/siwc/token-sharing-open-source/sign-in. It requests openid, profile and email. It does not request plan usage, offline access or access to conversations. Only the local host identifier, account metadata, a digest of the validated subject, the public client registration and the expiration are retained. No bearer credential or ID token is persisted. Renewing a saved connection goes through the browser. Schema 5 is not backward compatible with older previews.

The OAuth row identifies a person, not a workspace. A repeated subject updates the existing row. A different identity cannot overwrite the selected row. An OAuth row cannot launch the embedded session engine. Separate profile remains a distinct login mode.

Test cases cover local callback parsing, mismatched audience, nonce and expiry, catalog deduplication, rejection of wrong subjects and the dashboard callback interface. Those checks do not prove the live provider accepts the registration. A real sign-in requires the account owner's Chrome interaction.
