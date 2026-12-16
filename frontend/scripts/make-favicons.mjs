import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(scriptDir, '../public');
const inputPath = resolve(publicDir, 'logo.png');
const iconSizes = [16, 32, 48];
const pngOutputs = [
  ['favicon-32.png', 32],
  ['favicon-48.png', 48],
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
];

async function findEmblemBounds() {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bounds = null;
  for (let y = 0; y < info.height; y += 1) {
    let left = info.width;
    let right = -1;
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      const [red, green, blue, alpha] = data.subarray(offset, offset + 4);
      if (alpha > 8 && (red < 245 || green < 245 || blue < 245)) {
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }

    if (right < 0) {
      if (bounds) break;
      continue;
    }
    if (!bounds) bounds = { left, top: y, right, bottom: y };
    bounds.left = Math.min(bounds.left, left);
    bounds.right = Math.max(bounds.right, right);
    bounds.bottom = y;
  }

  if (!bounds) throw new Error(`No emblem artwork found in ${inputPath}`);
  return {
    left: bounds.left,
    top: bounds.top,
    width: bounds.right - bounds.left + 1,
    height: bounds.bottom - bounds.top + 1,
  };
}

async function makeIconPng(size, crop) {
  const innerSize = Math.floor(size * 0.9);
  const emblem = await sharp(inputPath)
    .extract(crop)
    .resize(innerSize, innerSize, { fit: 'inside' })
    .png()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = emblem.info;
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{
      input: emblem.data,
      left: Math.floor((size - width) / 2),
      top: Math.floor((size - height) / 2),
    }])
    .png()
    .toBuffer();
}

function makeIco(entries) {
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  let offset = header.length;
  entries.forEach(({ size, data }, index) => {
    const entryOffset = 6 + index * 16;
    header.writeUInt8(size === 256 ? 0 : size, entryOffset);
    header.writeUInt8(size === 256 ? 0 : size, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2);
    header.writeUInt8(0, entryOffset + 3);
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(data.length, entryOffset + 8);
    header.writeUInt32LE(offset, entryOffset + 12);
    offset += data.length;
  });

  return Buffer.concat([header, ...entries.map(({ data }) => data)]);
}

async function main() {
  await mkdir(publicDir, { recursive: true });
  const crop = await findEmblemBounds();
  for (const [filename, size] of pngOutputs) {
    await writeFile(resolve(publicDir, filename), await makeIconPng(size, crop));
  }

  const icoEntries = await Promise.all(iconSizes.map(async (size) => ({
    size,
    data: await makeIconPng(size, crop),
  })));
  await writeFile(resolve(publicDir, 'favicon.ico'), makeIco(icoEntries));
  console.log(`Created favicon assets from emblem crop ${crop.width}x${crop.height} at (${crop.left}, ${crop.top}).`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
