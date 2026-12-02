import type { Adapter, AdapterId, PageLocation } from './adapter';
import { claudeDocs } from './claude-docs';
import { googleDocs } from './google-docs';

/** One adapter per id; the compiler rejects a missing or mismatched entry. */
export const ADAPTERS: { readonly [Id in AdapterId]: Adapter<Id> } = {
  'google-docs': googleDocs,
  'claude-docs': claudeDocs,
};

/** The adapter for this page or frame, if any. */
export function adapterFor(location: PageLocation, isTopFrame: boolean): Adapter | null {
  for (const adapter of Object.values(ADAPTERS)) {
    if (adapter.frames === 'top' && !isTopFrame) continue;
    if (adapter.matches(location)) return adapter;
  }
  return null;
}
