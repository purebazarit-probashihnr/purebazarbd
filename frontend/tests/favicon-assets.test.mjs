import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const frontendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(frontendDir, 'public');
const layout = readFileSync(resolve(frontendDir, 'src/app/layout.jsx'), 'utf8');
const pngSizes = new Map([
  ['favicon-32.png', 32],
  ['favicon-48.png', 48],
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
]);

describe('favicon assets', () => {
  it('includes the expected PNG dimensions and a multi-size ICO', () => {
    for (const [filename, expectedSize] of pngSizes) {
      const path = resolve(publicDir, filename);
      assert.ok(existsSync(path), `${filename} is missing`);
      const png = readFileSync(path);
      assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(16), expectedSize, `${filename} width`);
      assert.equal(png.readUInt32BE(20), expectedSize, `${filename} height`);
    }

    const icoPath = resolve(publicDir, 'favicon.ico');
    assert.ok(existsSync(icoPath), 'favicon.ico is missing');
    const ico = readFileSync(icoPath);
    assert.equal(ico.readUInt16LE(0), 0);
    assert.equal(ico.readUInt16LE(2), 1);
    assert.equal(ico.readUInt16LE(4), 3);
    assert.deepEqual(
      Array.from({ length: 3 }, (_, index) => ico.readUInt8(6 + index * 16) || 256),
      [16, 32, 48],
    );
  });

  it('references the dedicated icon assets with cache version 5', () => {
    for (const filename of [
      'favicon-32.png',
      'favicon-48.png',
      'favicon.ico',
      'apple-touch-icon.png',
    ]) {
      assert.ok(layout.includes(`/${filename}?v=5`), `layout does not reference ${filename}?v=5`);
    }
  });
});
