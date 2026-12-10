/**
 * Generates the PWA / TWA / Apple touch icons, the favicon and the header
 * logos from the brand sources in `assets/brand/`.
 *
 * - `icon-source.png`: the square "MM" film-strip mark (rounded corners, transparent outside).
 * - `logo-wide.png`: the wide "EL VIP DE MM" film strip.
 *
 * Run with `pnpm icons:generate` and commit the outputs.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const iconSource = path.join(root, 'assets/brand/icon-source.png');
const wideSource = path.join(root, 'assets/brand/logo-wide.png');

async function ensureDir(file: string) {
  await mkdir(path.dirname(file), { recursive: true });
}

/** The mark's own black, sampled on the left edge, away from letters and holes. */
async function sampleBlack(): Promise<{ r: number; g: number; b: number }> {
  const { data, info } = await sharp(iconSource)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const x = Math.round(info.width * 0.04);
  const y = Math.round(info.height * 0.5);
  const i = (y * info.width + x) * info.channels;
  return { r: data[i], g: data[i + 1], b: data[i + 2] };
}

/** The mark at `size` px, flattened on `bg` so the rounded corners fill in. */
async function squareMark(size: number, bg: { r: number; g: number; b: number }) {
  // flatten at full size first so anti-aliased corner pixels blend into the black
  const flat = await sharp(iconSource).flatten({ background: bg }).png().toBuffer();
  return sharp(flat).resize(size, size).png().toBuffer();
}

/** The mark scaled to `scale` of the canvas, centred on a full `bg` canvas. */
async function paddedMark(
  size: number,
  scale: number,
  bg: { r: number; g: number; b: number },
) {
  const inner = Math.round(size * scale);
  const mark = await squareMark(inner, bg);
  return sharp({
    create: { width: size, height: size, channels: 3, background: bg },
  })
    .composite([{ input: mark, gravity: 'centre' }])
    .png()
    .toBuffer();
}

/** An ICO file wrapping PNG payloads (sharp cannot write ICO). */
function buildIco(images: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); // colours in palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

async function write(file: string, data: Buffer) {
  const target = path.join(root, file);
  await ensureDir(target);
  await writeFile(target, data);
  console.log(`wrote ${file}`);
}

const black = await sampleBlack();
console.log(`mark black: rgb(${black.r}, ${black.g}, ${black.b})`);

// purpose "any": full-bleed mark
await write('public/icons/icon-192.png', await squareMark(192, black));
await write('public/icons/icon-512.png', await squareMark(512, black));
// purpose "maskable": whole mark inside the central safe circle (70%)
await write('public/icons/maskable-512.png', await paddedMark(512, 0.7, black));
// iOS rounds the corners itself and wants no transparency
await write('src/app/apple-icon.png', await squareMark(180, black));
// favicon: 16, 32 and 48 px
await write(
  'src/app/favicon.ico',
  buildIco(
    await Promise.all(
      [16, 32, 48].map(async (size) => ({
        size,
        // Next decodes ICO payloads as 32-bit RGBA only
        png: await sharp(await squareMark(size, black))
          .ensureAlpha()
          .png({ palette: false })
          .toBuffer(),
      })),
    ),
  ),
);
// header logos
await write('public/brand/logo.png', await sharp(wideSource).trim().png().toBuffer());
await write('public/brand/mark.png', await squareMark(128, black));
