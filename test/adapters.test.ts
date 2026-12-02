import { describe, expect, it } from 'vitest';
import { ADAPTERS, adapterFor } from '../src/adapters';

const at = (url: string, top = true): string | undefined => adapterFor(new URL(url), top)?.id;

describe('adapterFor', () => {
  it('picks Google Docs for documents, in the top frame only', () => {
    expect(at('https://docs.google.com/document/d/abc/edit')).toBe('google-docs');
    expect(at('https://docs.google.com/document/d/abc/edit', false)).toBeUndefined();
    expect(at('https://docs.google.com/spreadsheets/d/abc/edit')).toBeUndefined();
  });

  it('picks Claude Docs in the artifact frame', () => {
    expect(at('https://52f77bf7-56db.frame.claudeusercontent.com/_t', false)).toBe('claude-docs');
  });

  it('leaves claude.ai pages alone (the chat box stays a normal text box)', () => {
    expect(at('https://claude.ai/artifact/BFDUFpaCqQcVE4Gpbe1ZL5')).toBeUndefined();
    expect(at('https://claude.ai/new')).toBeUndefined();
    expect(at('https://frame.claudeusercontent.com.evil.com/', false)).toBeUndefined();
  });

  it('keys every adapter by its own id', () => {
    for (const [id, adapter] of Object.entries(ADAPTERS)) expect(adapter.id).toBe(id);
  });
});
