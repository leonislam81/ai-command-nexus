# Orvian Windows · ChatGPT identity integration

Status: blocked on public-client registration. The real Chrome test of dynamic registration reached the OpenAI approval page, then returned invalid_client before the callback. No verified account was created. The build now requires an explicitly registered public client and will not repeat that unsuccessful registration.

1. Review https://developers.openai.com/siwc/request-client-id for access requirements. If OAuth apps is available, check whether OpenAI permits a desktop public client with token authentication method none and the exact redirect http://127.0.0.1:1455/auth/callback. If not permitted, this build cannot use that registration. A hosted HTTPS callback would require a distinct deployment.
2. Only after registration, put the public client ID beginning with oaiapp_ in %LOCALAPPDATA%\com.orvian.desktop.preview\openai-client-id.txt. Do not supply a client secret. The ID must belong to Orvian.
3. Choose Add account → Use Chrome → ChatGPT. Complete the provider's own account selection and consent. The app waits four minutes and validates the state, PKCE exchange, RS256 signature, issuer, audience, nonce and expiry. During review, use an eligible organization account.
4. Confirm that the verified identity appears in the dashboard and survives restart. Check a second identity and verify that selecting the wrong identity cannot overwrite the first. These live checks remain outstanding.

This integration requests openid, profile and email. It retains the public registration, a digest of the validated subject, local display metadata and expiry. No ID token, access token or refresh token is persisted. An OAuth record does not import site cookies, open an authenticated ChatGPT web session or grant chat access. A separate profile is a distinct login mode. Schema 6 cannot be opened by earlier preview builds.
