# Contributing

Thanks for helping. Issues and pull requests are both welcome.

## Setup

```sh
npm install
npx playwright install chromium   # once: the browser the interaction tests use
npm run check                     # everything CI runs
```

`npm run dev` builds the extension into `dist/` and reloads it on save; see the README for loading it into Chrome.

## Tests

`npm run check` runs typecheck, lint, the unit tests with a coverage floor, a build, and the interaction tests. CI runs the same command on every push and pull request, and a release won't publish unless it passes.

### Unit tests (`npm test`, test/)

They run the vim engine against `test/fake-docs.ts`, a small model of a Google Doc. Each test reads as "this text and cursor, these keys, this result":

```ts
expect(run('foo b|ar baz', 'diw', b)).toBe('foo | baz');
```

`|` is the caret: the normal-mode cursor is on the character after it. `[ ]` marks a selection. Keys use vim notation: `<Esc>`, `<CR>`, `<BS>` and `<C-r>`. `both(...)` runs a test twice: once with Mac-style Docs shortcuts, once with Windows-style ones.

| File | Covers |
|---|---|
| `test/commands.test.ts` | every command in the README's Supported table |
| `test/behavior.test.ts` | text-aware commands: `f t`, words, text objects, line pastes |
| `test/engine.test.ts` | the exact key sequences the engine sends when it can't read the text |
| `test/docs.test.ts` | the shortcut, modifiers and keyCode sent to Docs for each action, per platform |
| others | key handling, settings, adapters, the badge, the logo files |

### Interaction tests (`npm run test:e2e`, e2e/)

They load the production build into Chromium and press real keys. Fixture pages are served at the real addresses (`docs.google.com/document/...`, `claude.ai/artifact/...` and its `claudeusercontent.com` frame), so the extension's own matching and frame handling run too. Nothing reaches the network.

- **Google Docs** (`e2e/docs.spec.ts`): the fixture page has Docs' hidden input iframe, and it answers Docs' shortcuts and synthetic copy events. Its document is the same `FakeDocs` the unit tests use. It only understands the shortcuts Docs uses on the platform under test, so the suite runs twice: `docs-mac` and `docs-win`. Every case also checks that no key leaked through to the page outside insert mode.
- **Claude Docs** (`e2e/claude-docs.spec.ts`): a real Tiptap editor (what Claude Docs uses) in a sandboxed `about:srcdoc` frame, two frames deep, like the real page. Caret movement follows the browser's native rules for the OS it runs on. Cases tagged `@any-os` (line commands, which use the adapter's own paragraph jumps) also run as `claude-docs-win`, with a Windows user agent, so a Mac catches what would break on Windows and Linux.
- **The extension** (`e2e/extension.spec.ts`): content-script registration, the toolbar icon's state, toggling, the settings page.

Add `-- --headed` to watch them, or `-- --project=docs-win` to run one project.

### What the tests can't see

Real Google Docs and Claude Docs need a signed-in account, so CI can't use them. The fixtures model their behavior as we understand it. A change on Google's or Anthropic's side won't fail a test here, so check behavior that depends on the editor in a real document too (see "Unverified against live Docs" in the README).

## Known bugs are tests too

A known bug is written as the *correct* expectation:

- unit tests: `bug('...', (b) => { ... })` in `test/harness.ts`;
- interaction tests: `test.fail('BUG: ...', ...)`.

The test passes while the bug is there. When a change fixes the bug, the test fails and says so. Then turn it into an ordinary test (`both(...)` or `test(...)`).

## Making a change

- **Fixing a bug:** start with a failing test that shows it, or flip its `bug(...)`.
- **Adding a command:** add rows to `test/commands.test.ts` and update the README's Supported table. If the command sends Docs a shortcut it hasn't used before, also add it to `test/docs.test.ts` and to the fixture (`e2e/fixtures/docs-page.ts`).
- **Adding an editor:** write the adapter (`src/adapters/`, see the README), then a fixture page and a spec under `e2e/` that drives the editor through the extension.

Keep the TypeScript strict. `npm run check` must pass before a pull request is merged.
