/// <reference types="node" />
// The hjkl logo: four keycaps, h j k l, with l lit. Defined once, below, as
// shapes in a 128x128 design space, and drawn from that definition both as
// PNGs (the toolbar and manifest icons, written at build time) and as SVG
// (assets/logo.svg, for the README and store listing). No binary assets to
// keep in sync, and no font: the letters are pen strokes.
//   active:   lit up, vim is running in this tab
//   inactive: grey, vim isn't available (or is switched off)
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

export const ICON_SIZES = [16, 32, 48, 128] as const;

type RGB = readonly [number, number, number];
type Role = 'bg' | 'face' | 'top' | 'fg' | 'accent' | 'accentEdge' | 'ink';
type Palette = Readonly<Record<Role, RGB>>;
export type Variant = 'active' | 'inactive';

const PALETTES: Readonly<Record<Variant, Palette>> = {
  active: {
    bg: [30, 30, 46],
    face: [42, 43, 60],
    top: [69, 71, 90],
    fg: [205, 214, 244],
    accent: [137, 180, 250], // the block caret hjkl draws in the editor
    accentEdge: [89, 113, 158],
    ink: [30, 30, 46],
  },
  inactive: {
    bg: [60, 60, 68],
    face: [76, 76, 85],
    top: [98, 98, 107],
    fg: [164, 164, 173],
    accent: [138, 138, 147],
    accentEdge: [103, 103, 111],
    ink: [60, 60, 68],
  },
};

type Shape =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly r: number }
  | { readonly kind: 'line'; readonly ax: number; readonly ay: number; readonly bx: number; readonly by: number }
  /** A stroked arc from angle `from` to `to` (degrees, clockwise, 0 = east, as in SVG). */
  | { readonly kind: 'arc'; readonly cx: number; readonly cy: number; readonly r: number; readonly from: number; readonly to: number }
  | { readonly kind: 'dot'; readonly cx: number; readonly cy: number; readonly r: number };

interface Layer {
  readonly shape: Shape;
  readonly role: Role;
}

const PEN = 4.6; // letter stroke width

const line = (ax: number, ay: number, bx: number, by: number): Shape => ({ kind: 'line', ax, ay, bx, by });
const arc = (cx: number, cy: number, r: number, from: number, to: number): Shape => ({ kind: 'arc', cx, cy, r, from, to });

// Letters around (cx, cy), the middle of a keycap's face. Ascender cy-12,
// x-height cy-2, baseline cy+10, descender cy+16.
const LETTERS: Readonly<Record<'h' | 'j' | 'k' | 'l', (cx: number, cy: number) => readonly Shape[]>> = {
  h: (cx, cy) => [line(cx - 6, cy - 12, cx - 6, cy + 10), arc(cx, cy + 2, 6, 180, 360), line(cx + 6, cy + 2, cx + 6, cy + 10)],
  j: (cx, cy) => [
    { kind: 'dot', cx: cx + 3, cy: cy - 11, r: 2.9 },
    line(cx - 4, cy - 3, cx + 3, cy - 3),
    line(cx + 3, cy - 3, cx + 3, cy + 11),
    arc(cx - 2, cy + 11, 5, 0, 150),
  ],
  k: (cx, cy) => [line(cx - 6, cy - 12, cx - 6, cy + 10), line(cx + 6, cy - 2, cx - 5, cy + 4), line(cx - 1, cy + 2, cx + 6, cy + 10)],
  // A curved tail, so it can't be read as a 1.
  l: (cx, cy) => [
    line(cx - 7, cy - 12, cx - 2, cy - 12),
    line(cx - 2, cy - 12, cx - 2, cy + 4),
    arc(cx + 4, cy + 4, 6, 90, 180),
    line(cx + 4, cy + 10, cx + 7, cy + 10),
  ],
};

function keycap(x: number, y: number, letter: keyof typeof LETTERS, lit: boolean): Layer[] {
  const glyph = LETTERS[letter](x + 23, y + 20).map((shape) => ({ shape, role: lit ? 'ink' : 'fg' }) as const);
  return [
    { shape: { kind: 'rect', x, y, w: 46, h: 46, r: 10 }, role: lit ? 'accentEdge' : 'face' },
    { shape: { kind: 'rect', x: x + 4, y: y + 2, w: 38, h: 36, r: 8 }, role: lit ? 'accent' : 'top' },
    ...glyph,
  ];
}

/** The logo, back to front. */
const LOGO: readonly Layer[] = [
  { shape: { kind: 'rect', x: 0, y: 0, w: 128, h: 128, r: 28 }, role: 'bg' },
  ...keycap(14, 14, 'h', false),
  ...keycap(68, 14, 'j', false),
  ...keycap(14, 68, 'k', false),
  ...keycap(68, 68, 'l', true),
];

/**
 * At 16px the letters are under a pixel wide and turn to mush, so the
 * smallest icon is just the four keys, l lit.
 */
const LOGO_SMALL: readonly Layer[] = [
  { shape: { kind: 'rect', x: 0, y: 0, w: 128, h: 128, r: 28 }, role: 'bg' },
  ...([[14, 14], [68, 14], [14, 68], [68, 68]] as const).map(
    ([x, y], i): Layer => ({ shape: { kind: 'rect', x, y, w: 46, h: 46, r: 10 }, role: i === 3 ? 'accent' : 'top' }),
  ),
];

// --- PNG ---------------------------------------------------------------------

function segment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const px = x - ax;
  const py = y - ay;
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - t * dx, py - t * dy);
}

/** Signed distance from (x, y) to the shape: <= 0 is inside. */
function distance(s: Shape, x: number, y: number): number {
  switch (s.kind) {
    case 'rect': {
      const qx = Math.abs(x - (s.x + s.w / 2)) - (s.w / 2 - s.r);
      const qy = Math.abs(y - (s.y + s.h / 2)) - (s.h / 2 - s.r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - s.r;
    }
    case 'line':
      return segment(x, y, s.ax, s.ay, s.bx, s.by) - PEN / 2;
    case 'arc': {
      const angle = (Math.atan2(y - s.cy, x - s.cx) * 180) / Math.PI;
      const sweep = (((angle - s.from) % 360) + 360) % 360;
      if (sweep <= s.to - s.from) return Math.abs(Math.hypot(x - s.cx, y - s.cy) - s.r) - PEN / 2;
      const end = (deg: number): number =>
        Math.hypot(x - (s.cx + s.r * Math.cos((deg * Math.PI) / 180)), y - (s.cy + s.r * Math.sin((deg * Math.PI) / 180)));
      return Math.min(end(s.from), end(s.to)) - PEN / 2;
    }
    case 'dot':
      return Math.hypot(x - s.cx, y - s.cy) - s.r;
  }
}

/**
 * Draws the logo at `size` px, `pad` px of transparent margin on each side
 * (the Web Store wants a 128px icon with 96px of artwork).
 */
function render(size: number, palette: Palette, pad = 0): Buffer {
  const SS = 4; // supersampling per axis
  const scale = 128 / (size - 2 * pad);
  const layers = size - 2 * pad <= 16 ? LOGO_SMALL : LOGO;
  const rowBytes = size * 4 + 1;
  const raw = Buffer.alloc(rowBytes * size);
  for (let py = 0; py < size; py++) {
    raw[py * rowBytes] = 0; // PNG filter: none
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let inside = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS - pad) * scale;
          const y = (py + (sy + 0.5) / SS - pad) * scale;
          let top: Role | null = null;
          for (const layer of layers) if (distance(layer.shape, x, y) <= 0) top = layer.role;
          if (top === null) continue;
          inside++;
          const rgb = palette[top];
          for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (rgb[c] ?? 0);
        }
      }
      const o = py * rowBytes + 1 + px * 4;
      for (let c = 0; c < 3; c++) raw[o + c] = inside === 0 ? 0 : Math.round((sum[c] ?? 0) / inside);
      raw[o + 3] = Math.round((inside / (SS * SS)) * 255);
    }
  }
  return encodePng(size, raw);
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size: number, raw: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- SVG ---------------------------------------------------------------------

const hex = (rgb: RGB): string => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
const n = (v: number): string => String(Math.round(v * 100) / 100);

function svgShape(s: Shape, color: string): string {
  const pen = `fill="none" stroke="${color}" stroke-width="${n(PEN)}" stroke-linecap="round" stroke-linejoin="round"`;
  switch (s.kind) {
    case 'rect':
      return `<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}" rx="${n(s.r)}" fill="${color}"/>`;
    case 'line':
      return `<line x1="${n(s.ax)}" y1="${n(s.ay)}" x2="${n(s.bx)}" y2="${n(s.by)}" ${pen}/>`;
    case 'arc': {
      const at = (deg: number): string =>
        `${n(s.cx + s.r * Math.cos((deg * Math.PI) / 180))} ${n(s.cy + s.r * Math.sin((deg * Math.PI) / 180))}`;
      const large = s.to - s.from > 180 ? 1 : 0;
      return `<path d="M${at(s.from)} A${n(s.r)} ${n(s.r)} 0 ${String(large)} 1 ${at(s.to)}" ${pen}/>`;
    }
    case 'dot':
      return `<circle cx="${n(s.cx)}" cy="${n(s.cy)}" r="${n(s.r)}" fill="${color}"/>`;
  }
}

/** The logo as a standalone SVG document. */
export function logoSvg(variant: Variant = 'active'): string {
  const palette = PALETTES[variant];
  const body = LOGO.map((l) => '  ' + svgShape(l.shape, hex(palette[l.role]))).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="hjkl">\n${body}\n</svg>\n`;
}

// --- Output ------------------------------------------------------------------

/** Toolbar icons for both states, plus store-128.png (padded) for the manifest. */
export function writeIcons(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const [variant, palette] of Object.entries(PALETTES)) {
    for (const size of ICON_SIZES) writeFileSync(`${dir}/${variant}-${String(size)}.png`, render(size, palette));
  }
  writeFileSync(`${dir}/store-128.png`, render(128, PALETTES.active, 16));
}

/** The logo files kept in the repo (assets/), for the README and store listing. */
export function writeAssets(dir: string): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/logo.svg`, logoSvg('active'));
  writeFileSync(`${dir}/logo-inactive.svg`, logoSvg('inactive'));
  writeFileSync(`${dir}/logo-512.png`, render(512, PALETTES.active));
}
