// The adapter contract. The vim engine knows nothing about any particular
// editor; an adapter tells it how to drive one, and where its keystrokes come
// from. The runtime (src/runtime.ts) does everything else: key routing, the
// status badge, toggling and reporting to the toolbar icon.
import type { Clipboard, EditorBehavior, Keys, TextReader } from '../types';

/** Every adapter, by id. Adding an adapter means adding its id here first. */
export type AdapterId = 'google-docs' | 'claude-docs';

/** How to drive the editor: what the engine is built from. */
export interface EditorSurface {
  readonly keys: Keys;
  readonly clip: Clipboard;
  /** Reads the selected text. Without it, text-aware motions fall back to editor jumps. */
  readonly text?: TextReader;
  readonly behavior: EditorBehavior;
}

/** Where the editor's keystrokes arrive. */
export interface KeySource {
  /**
   * Documents to listen on for keydown (capture phase). Polled, because
   * editors load late and some swap their input frames. Empty until the
   * editor is on the page.
   */
  documents(): readonly Document[];
  /** Whether a keydown is aimed at the editor (and not, say, a search box). */
  accepts(e: KeyboardEvent): boolean;
}

export interface Connection {
  readonly surface: EditorSurface;
  readonly source: KeySource;
}

/** The parts of a URL adapters match on (a Location or a URL). */
export type PageLocation = Pick<Location, 'hostname' | 'pathname'>;

export interface Adapter<Id extends AdapterId = AdapterId> {
  readonly id: Id;
  /** Shown to people, e.g. in the toolbar title. */
  readonly name: string;
  /** 'top': only the page itself. 'all': iframes too (for editors that live in a frame). */
  readonly frames: 'top' | 'all';
  /** Whether this page (or frame) is this adapter's editor. */
  matches(location: PageLocation): boolean;
  /** Called once, when the adapter is chosen. */
  connect(): Connection;
}
