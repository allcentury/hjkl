// Stubs the Docs layer with a recorder and checks the primitive sequences the
// engine emits when it can't read text (its fallback path). Behavior with text
// is covered in behavior.test.ts.
import { describe, expect, test } from 'vitest';
import { VimEngine } from '../src/engine';
import type { Clipboard, EditorBehavior, Keys } from '../src/types';

const MAC: EditorBehavior = { wordStyle: 'end', paraStyle: 'end', linePaste: 'insert' };
const WIN: EditorBehavior = { wordStyle: 'start', paraStyle: 'start', linePaste: 'insert' };

function setup(behavior: EditorBehavior): { engine: VimEngine; type: (...keys: string[]) => string[] } {
  const log: string[] = [];
  const mv = (name: string) => (select = false): void => {
    log.push(select ? `${name}+S` : name);
  };
  const act = (name: string) => (): void => {
    log.push(name);
  };
  const keys: Keys = {
    left: mv('left'), right: mv('right'), up: mv('up'), down: mv('down'),
    home: mv('home'), end: mv('end'), wordL: mv('wordL'), wordR: mv('wordR'),
    paraUp: mv('paraUp'), paraDown: mv('paraDown'), docStart: mv('docStart'), docEnd: mv('docEnd'),
    pageUp: mv('pageUp'), pageDown: mv('pageDown'),
    backspace: act('backspace'), del: act('del'), enter: act('enter'),
    undo: act('undo'), redo: act('redo'), indent: act('indent'), outdent: act('outdent'),
    find: act('find'), findNext: act('findNext'), findPrev: act('findPrev'),
    send: (k) => { log.push(`send:${k}`); },
  };
  const clip: Clipboard = {
    copy: act('COPY'),
    paste: act('PASTE'),
    insertText: (t) => { log.push(`TEXT:${t}`); },
  };
  const engine = new VimEngine({ keys, clip, behavior });
  const type = (...input: string[]): string[] => {
    log.length = 0;
    for (const k of input) engine.feed(k);
    return [...log];
  };
  return { engine, type };
}

const PARA_START_MAC = ['paraDown', 'right', 'paraUp'];
const PARA_START_WIN = ['paraDown', 'paraUp'];

describe('operators and motions', () => {
  test('counts multiply across operator and motion', () => {
    const { type } = setup(WIN);
    expect(type('2', 'd', '3', 'w')).toEqual([...Array<string>(6).fill('wordR+S'), 'COPY', 'backspace']);
  });

  test('w with mac-style word jumps', () => {
    const { type } = setup(MAC);
    expect(type('w')).toEqual(['wordR', 'wordR', 'wordL']);
  });

  test('cw behaves like ce and enters insert mode', () => {
    const { engine, type } = setup(MAC);
    expect(type('c', 'w')).toEqual(['right+S', 'wordR+S', 'COPY', 'backspace']);
    expect(engine.mode).toBe('insert');
  });

  test('ciw selects the inner word', () => {
    const { type } = setup(MAC);
    expect(type('c', 'i', 'w')).toEqual(['right', 'wordL', 'wordR+S', 'COPY', 'backspace']);
  });

  test('gg moves; dG deletes to the end linewise', () => {
    const { engine, type } = setup(WIN);
    expect(type('g', 'g')).toEqual(['docStart']);
    expect(type('d', 'G')).toEqual([...PARA_START_WIN, 'docEnd+S', 'COPY', 'backspace']);
    expect(engine.register).toBe('line');
  });

  test('d$ and D', () => {
    const { type } = setup(WIN);
    expect(type('d', '$')).toEqual(['end+S', 'COPY', 'backspace']);
    expect(type('D')).toEqual(['end+S', 'COPY', 'backspace']);
  });

  test('>> indents the paragraph', () => {
    const { type } = setup(WIN);
    expect(type('>', '>')).toEqual([...PARA_START_WIN, 'paraDown+S', 'indent', 'left']);
  });

  test('Escape clears a pending operator and count', () => {
    const { engine, type } = setup(WIN);
    type('2', 'd', 'Escape');
    expect(engine.op).toBeNull();
    expect(engine.count).toBe('');
  });

  test('0 is a motion, but extends a count', () => {
    const { type } = setup(WIN);
    expect(type('0')).toEqual(['home']);
    expect(type('1', '0', 'l')).toHaveLength(10);
  });
});

describe('registers', () => {
  test('dd selects the whole paragraph and cuts it linewise', () => {
    const { engine, type } = setup(MAC);
    expect(type('d', 'd')).toEqual([...PARA_START_MAC, 'paraDown+S', 'right+S', 'COPY', 'backspace']);
    expect(engine.register).toBe('line');
  });

  test('yy then p pastes below the paragraph; yw then p pastes after the cursor', () => {
    const { type } = setup(WIN);
    type('y', 'y');
    expect(type('p')).toEqual(['paraDown', 'PASTE', 'paraUp']);
    expect(type('P')).toEqual([...PARA_START_WIN, 'PASTE', 'paraUp']);
    type('y', 'w');
    expect(type('p')).toEqual(['right', 'PASTE']);
  });
});

describe('dot repeat and r', () => {
  test('. repeats a change including the text typed after it', () => {
    const { engine, type } = setup(WIN);
    type('c', 'w');
    for (const k of ['h', 'i', 'Backspace', 'e', 'y']) engine.recordInsertKey(k);
    engine.exitInsert();
    expect(type('.')).toEqual([
      'right+S', 'wordR+S', 'left+S', 'COPY', 'backspace',
      'TEXT:hi', 'send:Backspace', 'TEXT:ey', 'left',
    ]);
    expect(engine.mode).toBe('normal');
  });

  test('moving with arrows in insert mode restarts the recorded insert', () => {
    const { engine, type } = setup(WIN);
    type('i');
    engine.recordInsertKey('a');
    engine.recordInsertKey('ArrowLeft');
    engine.recordInsertKey('b');
    engine.exitInsert();
    expect(type('.')).toEqual(['TEXT:b', 'left']);
  });

  test('3rx replaces three characters', () => {
    const { type } = setup(WIN);
    expect(type('3', 'r', 'x')).toEqual(['right+S', 'right+S', 'right+S', 'TEXT:xxx', 'left']);
  });
});

describe('visual modes', () => {
  test('V j k rebuilds the linewise selection around the anchor', () => {
    const { engine, type } = setup(WIN);
    type('V');
    expect(type('j')).toEqual(['left', 'paraDown+S', 'paraDown+S']);
    expect(type('k', 'k')).toEqual(['left', 'paraDown+S', 'left', 'paraDown', 'paraUp+S', 'paraUp+S']);
    expect(engine.vline).toBe(-1);
    expect(type('d')).toEqual(['COPY', 'backspace']);
    expect(engine.mode).toBe('normal');
    expect(engine.register).toBe('line');
  });

  test('v w y yanks charwise and collapses', () => {
    const { engine, type } = setup(WIN);
    expect(type('v', 'w', 'y')).toEqual(['right+S', 'wordR+S', 'COPY', 'left']);
    expect(engine.register).toBe('char');
    expect(engine.mode).toBe('normal');
  });

  test('v c enters insert mode', () => {
    const { engine, type } = setup(WIN);
    type('v', 'e', 'c');
    expect(engine.mode).toBe('insert');
  });
});

