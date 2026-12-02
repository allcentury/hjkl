/// <reference types="node" />
// Regenerates assets/ (logo.svg, logo-inactive.svg, logo-512.png) from the
// logo defined in scripts/icons.ts. test/icons.test.ts fails if they drift.
import { writeAssets } from './icons.ts';

writeAssets('assets');
console.log('[assets] wrote assets/');
