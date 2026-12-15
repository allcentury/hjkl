/// <reference types="node" />
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..');
/** The production build under test. */
export const EXTENSION_DIR = join(ROOT, '.e2e/ext');
/** Fixture pages' scripts, bundled. */
export const BUILT_FIXTURES = join(ROOT, '.e2e/fixtures');
/** Fixture pages' HTML. */
export const FIXTURES = join(ROOT, 'e2e/fixtures');
