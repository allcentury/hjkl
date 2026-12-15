<img src="assets/logo.svg" width="96" height="96" alt="hjkl logo: four keycaps, h j k l, with l lit">

# hjkl

A Chrome extension (MV3) that adds modal, Vim-style editing to web editors: Google Docs and Claude Docs (claude.ai/artifact links).

<img src="assets/demo.gif" width="770" alt="hjkl in Google Docs: 4j moves down four lines, V j j selects three bullets, 3k moves back up, f&quot; jumps to a quote, and ci&quot; replaces the quoted text">

## Install (unpacked)

```sh
npm install
npm run dev     # development: rebuilds and auto-reloads on save
npm run build   # production build (no dev code)
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick the **`dist/`** folder. You only need to do this once.

While `npm run dev` is running, each save rebuilds the extension, reloads it in Chrome, and reloads any open Google Docs tabs. Dev builds add a background worker and the `tabs` permission for this (`src/dev/reload.ts`). The worker connects to the watcher at `ws://127.0.0.1:35729`. Production builds include neither.

The mode indicator sits in the bottom-left corner. Click it to turn vim off or on.

**Toolbar icon:** blue while vim is running in the tab, grey when it isn't available, and grey with an `off` badge when you've switched it off. Click it to turn vim on or off in that tab. On a page where vim can't run, clicking opens the settings.

**Sites:** the settings page (right-click the icon → Options) lists the pages the extension loads on. Adding one asks Chrome for permission for that site. Google Docs and Claude Docs have editor support today; on other sites the extension loads but the icon stays grey.

## Adapters

Each editor gets an adapter (`src/adapters/`), typed by `Adapter<Id>` in `src/adapters/adapter.ts`. An adapter says which pages it matches and returns two things: an `EditorSurface` (caret moves, edits, clipboard, text reading) and a `KeySource` (which documents to listen on, which keydowns are for the editor). `src/runtime.ts` does the rest. `ADAPTERS` in `src/adapters/index.ts` is keyed by the `AdapterId` union, so adding an id without an adapter, or the reverse, fails to compile.

| Adapter | Matches | How it drives the editor |
|---|---|---|
| `google-docs` | docs.google.com/document | Synthetic shortcuts into Docs' hidden input iframe (`src/docs.ts`) |
| `claude-docs` | the `*.frame.claudeusercontent.com` frame (and its sandboxed `about:srcdoc` child) that claude.ai/artifact pages embed | `Selection.modify`, the editor's keymap and `execCommand` on the Tiptap/ProseMirror editor (`src/editable.ts`). Verified live: h j k l w b e gg f t dw dt ci" dd yy p P J u. `/` and `?` do nothing there; linewise p pastes plain text |

The Claude Docs editor sits two frames deep (claude.ai → claudeusercontent.com → a sandboxed `about:srcdoc` frame), so content scripts register with `allFrames` and, for whole-origin sites, `matchOriginAsFallback`. In dev builds, `window.postMessage('hjkl:frames', '*')` in a tab's console logs every frame's address, editables, focus and selection: the quickest way to start a new adapter.

## Supported

| | |
|---|---|
| Modes | normal, insert, visual (`v`), visual-line (`V`) |
| Motions | `h j k l` `w b e W B E` `0 ^ $` `gg G` `{ }` `Ctrl-d Ctrl-u` `f F t T ; ,`, with counts |
| Operators | `d c y > <` with any motion, doubled (`dd`, `cc`, `yy`, `>>`), counts on both sides (`2d3w`) |
| Text objects | `iw aw iW aW` `i" a" i' a'` `` i` a` `` (curly “smart quotes” too) `i( a( ib` `i[ a[` `i{ a{ iB` `i< a<` `ip ap` |
| Editing | `i a I A o O x X s S C D Y J r p P u Ctrl-r .` |
| Search | `/` and `?` open Docs' find bar; `n` / `N` go to the next / previous match |
| Visual | motions, `iw`/`ap`, then `d x y c s > < p r` |

A vim "line" (`dd`, `yy`, `cc`, `o`, `O`, `J`, `V`) is a Docs **paragraph**. `j`, `k`, `0` and `$` move by **visual** line, like `gj`/`gk` with wrap on.

The register is the system clipboard. The extension remembers whether you last yanked charwise or linewise, which decides where `p` puts the text.

`Cmd` shortcuts (Mac) and unhandled `Ctrl` shortcuts pass straight through to Docs.

## How it works

Docs draws text on a `<canvas>` and reads keystrokes from a hidden contenteditable inside `iframe.docs-texteventtarget-iframe`. The extension:

1. catches real keydowns there, in the capture phase (`src/content.ts`, `src/input.ts`);
2. runs them through the vim engine (`src/engine.ts`), which knows nothing about the DOM;
3. turns each vim command into Docs' own caret shortcuts, sent as synthetic keydowns. Examples: Option+arrows for words, Cmd+Up for the start of the doc, Shift+anything to select (`src/docs.ts`).

The extension can't read the document text directly. To get it, it selects to the edge of the paragraph and sends Docs a synthetic `copy` event with its own `DataTransfer`. Docs fills that with the selected text, and the system clipboard is never touched (`createDocsTextReader` in `src/docs.ts`). Word motions, `f F t T` and text objects use this text, with the vim rules in `src/text.ts`. If the text can't be read, word motions fall back to Docs' own word jumps. Words, finds and quote/bracket objects work within one paragraph; `w`/`b`/`e` use Docs' word jumps to cross into the next one.

## Unverified against live Docs

The engine is unit-tested, but these behaviors depend on Docs and still need checking in a real document. If any are wrong, the fix is usually one value in `defaultBehavior()` in `src/docs.ts`:

- `wordStyle`: does Option+Right (Mac) go to the end of the word or to the start of the next one?
- `paraStyle`: does Option+Down (Mac) go to the end of the paragraph or to the start of the next one?
- whether `execCommand('copy'/'paste')` from the content script triggers Docs' clipboard handling (needed for `y`, `d`, `p`);
- whether a synthetic `paste` event inserts text (needed for `r`, `J`, and `.` after inserting).

Verified in live Docs: Docs fills a synthetic `copy` event's `DataTransfer` with the selected text, so `f F t T` work.

Known edge cases: in the last paragraph of a doc, linewise `p` and `o` (on Windows-style paragraph jumps) can be off by one.

## Development

```sh
npm run check     # everything: tsc (strict), eslint (strict-type-checked), unit tests with a
                  # coverage floor, a build to a temp dir, and the interaction tests
npm test          # unit tests only (fast)
npm run test:e2e  # interaction tests: the built extension in Chromium, on fixture pages
npm run zip       # production build into release/, packaged as hjkl-<version>.zip
```

The interaction tests need Chromium once: `npx playwright install chromium`. CI (`.github/workflows/ci.yml`) runs `npm run check` on every push and pull request. [CONTRIBUTING.md](CONTRIBUTING.md) explains the test layers and how to add to them.

## Releasing

The version lives only in `package.json`; the build copies it into the manifest.

1. `npm run bump:patch` (or `bump:minor`, `bump:major`), then commit and push to `main`.
2. `.github/workflows/release.yml` sees a version with no release yet, runs the checks, builds `hjkl-<version>.zip` and publishes it as GitHub release `v<version>`.
3. Upload that zip in the Chrome Web Store developer dashboard.

The release workflow can also be started by hand from the Actions tab, e.g. to retry a failed run.

### Store listing images

`store/listing/` holds what the Web Store dashboard asks for: three 1280x800 screenshots and the 440x280 promo tile. `npm run store` renders them with headless Chrome from `store/src/` (captions are in `screenshot.html`) and the captures in `store/final/`.

To retake a capture: with `npm run dev` running, set the scene in a tab, then run `window.postMessage('hjkl:capture:<name>', '*')` in its console; the dev build saves the tab to `store/screenshots/<name>.png` (2x, ignored by git). Crop it to 16:10 at 1280x800 into `store/final/`. The window must have focus, or Chrome hides the caret.

Layout: `src/content.ts` picks an adapter for the page (`src/adapters/`); `src/background.ts` registers the content script for the configured sites and drives the icon; `src/options.*` is the settings page; `scripts/icons.ts` defines the logo (four keycaps, l lit) and draws the icons from it at build time; `npm run assets` regenerates the committed `assets/` copies (SVG and a 512px PNG), and a test fails if they drift.

Unit tests (`test/`) run the engine against `test/fake-docs.ts`, a small simulated document. Tests read as "this text and cursor, these keys, this result", and each one runs with both Mac-style and Windows-style Docs key behavior. Interaction tests (`e2e/`) drive the built extension in Chromium with real keystrokes. They run against a fake Docs page built on the same model, and against a real Tiptap editor nested like Claude Docs.

## Privacy

hjkl collects no data and makes no network requests. See [PRIVACY.md](PRIVACY.md).
