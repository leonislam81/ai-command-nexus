# Orvian 2 Windows · In-app workspace

This Windows build replaces the Chrome launch and OAuth paths. Earlier links are filtered from the native catalog without deleting the old entries. It reuses the preview's existing independent site profiles. The standalone Vite browser preview remains sample-only.

Pick a site, sign in on the right, return to the site after authentication, and choose Save account on the left. Repeat for a different account. Each entry has a separate WebView2 data directory. Select an account on the left to show its own site view. Use Dashboard to hide the site and Edit to rename, favorite or remove a profile. Removing a profile retires local site data. It does not delete the online account.

The site controls sign-in, interaction and expiration. Some identity services refuse embedded sign-in. Use the site's supported methods only. A provider may open a temporary sign-in popup in the same WebView2 environment. No Chrome session is imported. ChatGPT uses the existing local identity guard. Other sites use explicit user confirmation at the provider origin. This is not automatic identity verification. Only the manager has access to profile commands. This build does not include a password lock, split view or multi-AI dispatch.

Tests include the workspace UI adapter, intercepted session checks and the optional native roundtrip with disposable webviews on the same host window. Signed-in tests require owner interaction. Avoid recording messages, identity details or secrets in diagnostics.
