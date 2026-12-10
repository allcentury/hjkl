# Privacy policy

_Last updated: December 9, 2026_

hjkl is a Chrome extension that adds vim-style keyboard editing to Google Docs, Claude Docs and other editor sites you choose.

## What hjkl collects

Nothing. hjkl does not collect, store, sell or share personal data, document content, browsing history or usage analytics. It makes no network requests and has no servers.

## What stays on your device

- **Settings.** Whether vim is on and which sites it runs on are saved with Chrome's `storage.sync`. Chrome syncs them between your own browsers if you have Chrome sync turned on. They are never sent to the developer.
- **Clipboard.** Vim's yank, delete and change commands (`y`, `d`, `c`, `x`) put text on your system clipboard, and paste (`p`, `P`) reads from it, as vim does. The clipboard is used only when you press one of those keys, and the text goes only into the document you are editing.
- **Document content.** hjkl reads text in the editor only to carry out the command you typed, for example finding the next word for `w`. Everything happens locally in the page.

## Permissions

- **Site access** (docs.google.com, claude.ai, *.frame.claudeusercontent.com): to handle keystrokes inside those editors.
- **Optional site access:** requested only when you add another site on the settings page, and only for that site.
- **scripting:** to run hjkl's own packaged script on the sites above.
- **storage:** to save your settings.
- **clipboardRead / clipboardWrite:** for yank and paste, as described above.

## Changes

Any change to this policy will be published in this file, with a new date at the top.

## Contact

Open an issue at https://github.com/allcentury/hjkl/issues.
