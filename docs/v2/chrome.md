# Chrome profile links · Windows preview

The default Use Chrome flow supersedes the 05d OAuth-only picker. Choose a provider, choose a Chrome profile and press Open in Chrome. Check that the intended account is signed in before saving. The card stores a local alias, provider and a Chrome profile directory key. The optional registered identity feature remains separate.

On Windows this build lists standard Chrome profiles using the display name and last-used metadata in Chrome's Local State file. It checks that the named profile exists. It does not request passwords, copy cookie databases or attach to a running browser. It opens the configured provider home page through Chrome's profile-directory option.

One card corresponds to a provider/profile pair. Two cards for the same site require two different Chrome profiles. The card is a shortcut, not a guarantee of which user is currently signed in. If the site signs out, the user changes accounts, or Chrome recreates the profile directory, check the identity in Chrome again. Removing a card does not delete Chrome data. The privacy cover does not hide external Chrome windows.

Schema 7 adds a dedicated link table with cascading removal. The preview catalog cannot be opened by older builds after upgrade.
