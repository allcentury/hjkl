/// <reference types="node" />
// Draws the toolbar icon (a ">" prompt and a block cursor on a rounded square)
// and writes PNGs, so there are no binary assets to keep in sync.
//   active:   lit up, vim is running in this tab
//   inactive: grey, vim isn't available (or is switched off)
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

export const ICON_SIZES = [16, 32, 48, 128] as const;

type RGB = readonly [number, number, number];
interface Palette {
  readonly bg: RGB;
  readonly fg: RGB;
}

const PALETTES: Readonly<Record<'active' | 'inactive', Palette>> = {
  active: { bg: [137, 180, 250], fg: [30, 30, 46] },
  inactive: { bg: [154, 160, 168], fg: [245, 245, 247] },
};

// Shapes in a 128x128 design space; each returns a signed distance (<= 0 is inside).
function roundedSquare(x: number, y: number): number {
  const r = 28;
  const qx = Math.abs(x - 64) - (64 - r);
  const qy = Math.abs(y - 64) - (64 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function segment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const px = x - ax;
  const py = y - ay;
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - t * dx, py - t * dy);
}

function glyph(x: number, y: number): number {
  const stroke = 9;
  const chevron = Math.min(segment(x, y, 34, 40, 60, 64), segment(x, y, 60, 64, 34, 88)) - stroke;
  const block = Math.max(Math.abs(x - 85) - 12, Math.abs(y - 64) - 24);
  return Math.min(chevron, block);
}

function render(size: number, { bg, fg }: Palette): Buffer {
  const SS = 4; // supersampling per axis
  const scale = 128 / size;
  const rowBytes = size * 4 + 1;
  const raw = Buffer.alloc(rowBytes * size);
  for (let py = 0; py < size; py++) {
    raw[py * rowBytes] = 0; // PNG filter: none
    for (let px = 0; px < size; px++) {
      let inBg = 0;
      let inFg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) * scale;
          const y = (py + (sy + 0.5) / SS) * scale;
          if (roundedSquare(x, y) <= 0) {
            inBg++;
            if (glyph(x, y) <= 0) inFg++;
          }
        }
      }
      const cover = inBg / (SS * SS);
      const mix = inBg === 0 ? 0 : inFg / inBg;
      const o = py * rowBytes + 1 + px * 4;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round((bg[c] ?? 0) * (1 - mix) + (fg[c] ?? 0) * mix);
      raw[o + 3] = Math.round(cover * 255);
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

export function writeIcons(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const [variant, palette] of Object.entries(PALETTES)) {
    for (const size of ICON_SIZES) writeFileSync(`${dir}/${variant}-${String(size)}.png`, render(size, palette));
  }
}
