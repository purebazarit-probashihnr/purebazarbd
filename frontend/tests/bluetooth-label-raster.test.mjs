import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  buildBluetoothLabelBytes,
  createLabelPreviewRgba,
  getCenteredLabelBarcodeLayout,
  packLabelBitmap,
} = require('../src/services/bluetooth-label-raster.cjs');

function renderBluetoothTestLabel(label, labelType, sizeKey, options = {}) {
  const width = sizeKey === '38x25' ? 304 : 256;
  const height = sizeKey === '38x25' ? 200 : 144;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const texts = [];
  const rectangles = [];
  for (let index = 0; index < pixels.length; index += 4) pixels.set([255, 255, 255, 255], index);
  const context = {
    fillStyle: '#000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    font: '',
    measureText(text) {
      const fontSize = Number(this.font.match(/(\d+)px/)?.[1]) || 10;
      return { width: String(text).length * fontSize * 0.5 };
    },
    fillRect(x, y, rectWidth, rectHeight) {
      rectangles.push({ x, y, width: rectWidth, height: rectHeight, color: this.fillStyle });
      const color = this.fillStyle === '#fff' ? 255 : 0;
      for (let row = Math.max(0, Math.floor(y)); row < Math.min(height, Math.ceil(y + rectHeight)); row += 1) {
        for (let column = Math.max(0, Math.floor(x)); column < Math.min(width, Math.ceil(x + rectWidth)); column += 1) {
          pixels.set([color, color, color, 255], (row * width + column) * 4);
        }
      }
    },
    fillText(text, x, y) {
      texts.push({ text, x, y, font: this.font, align: this.textAlign });
      pixels.set([0, 0, 0, 255], (Math.floor(y) * width + Math.floor(x)) * 4);
    },
    getImageData() {
      return { data: pixels };
    },
  };
  let bitmap;
  const result = buildBluetoothLabelBytes(
    [label],
    labelType,
    sizeKey,
    () => ({ width, height, getContext: () => context }),
    options,
    (preview) => { bitmap = preview.bitmap; },
  );
  return { result, texts, rectangles, pixels, bitmap, width, height };
}

test('Bluetooth label polarity matches the XP-T361U black-ink-on-white output', () => {
  const rendered = renderBluetoothTestLabel({ name: 'Sample product', barcode: 'PB123456' }, 'barcode', '38x25');

  assert.notEqual(rendered.bitmap[0] & 0x80, 0);
  assert.ok(rendered.bitmap.some((byte) => byte !== 0));
  assert.equal(rendered.pixels[0], 255);
  assert.ok(rendered.rectangles.some(({ color, height }) => color === '#000' && height === 44));
  const shopName = rendered.texts.find(({ text }) => text === 'PureBazar');
  const shopPixel = Math.floor(shopName.y) * (rendered.width / 8) + Math.floor(shopName.x / 8);
  assert.equal(rendered.bitmap[shopPixel] & (0x80 >> (Math.floor(shopName.x) % 8)), 0);
});

test('TSPL BITMAP bytes use white=1, black=0, and set row-padding bits', () => {
  const white8 = new Uint8ClampedArray(8 * 4);
  const black8 = new Uint8ClampedArray(8 * 4);
  for (let pixel = 0; pixel < 8; pixel += 1) {
    white8.set([255, 255, 255, 255], pixel * 4);
    black8.set([0, 0, 0, 255], pixel * 4);
  }
  assert.deepEqual([...packLabelBitmap(white8, 8, 1)], [0xff]);
  assert.deepEqual([...packLabelBitmap(black8, 8, 1)], [0x00]);

  const white = new Uint8ClampedArray(5 * 2 * 4);
  const black = new Uint8ClampedArray(5 * 2 * 4);
  for (let pixel = 0; pixel < 5 * 2; pixel += 1) {
    white.set([255, 255, 255, 255], pixel * 4);
    black.set([0, 0, 0, 255], pixel * 4);
  }

  assert.deepEqual([...packLabelBitmap(white, 5, 2)], [0xff, 0xff]);
  assert.deepEqual([...packLabelBitmap(black, 5, 2)], [0x07, 0x07]);
});

test('label preview displays TSPL white bits as white and black bits as black without changing packed bytes', () => {
  const white = new Uint8ClampedArray(8 * 4);
  const black = new Uint8ClampedArray(8 * 4);
  for (let pixel = 0; pixel < 8; pixel += 1) {
    white.set([255, 255, 255, 255], pixel * 4);
    black.set([0, 0, 0, 255], pixel * 4);
  }
  const whiteBitmap = packLabelBitmap(white, 8, 1);
  const blackBitmap = packLabelBitmap(black, 8, 1);

  assert.deepEqual([...whiteBitmap], [0xff]);
  assert.deepEqual([...blackBitmap], [0x00]);
  assert.deepEqual([...createLabelPreviewRgba(whiteBitmap, 8, 1)], [...white]);
  assert.deepEqual([...createLabelPreviewRgba(blackBitmap, 8, 1)], [...black]);
});

test('Bluetooth label blocks fit within both sizes and preserve the barcode layout', () => {
  for (const sizeKey of ['38x25', '32x18']) {
    const rendered = renderBluetoothTestLabel({
      name: 'Organic Herbal Hair Oil with Natural Ingredients',
      barcode: 'PB123456',
      price: '2650.00',
      originalPrice: '3180.00',
    }, 'price', sizeKey);
    const { layout } = rendered.result;
    const barcode = getCenteredLabelBarcodeLayout('PB123456', sizeKey);

    assert.ok(layout.contentHeight <= rendered.height - layout.topMargin - layout.bottomMargin);
    assert.equal(layout.includeBrand, true);
    assert.equal(layout.topMargin, sizeKey === '38x25' ? 10 : 6);
    assert.equal(layout.bottomMargin, sizeKey === '38x25' ? 12 : 8);
    assert.equal(layout.gap, 4);
    assert.equal(layout.nameBarcodeGap, 6);
    assert.equal(layout.barsNumberGap, 4);
    assert.ok(Math.abs(barcode.leftGap - barcode.rightGap) <= 2);
    assert.equal(barcode.moduleWidth, 2);
    assert.equal(layout.barcodeHeight, sizeKey === '38x25' ? 44 : 30);
    const nameLines = rendered.texts.filter(({ text }) => !['PureBazar', 'PB123456', 'BDT 3180.00', 'BDT 2650.00'].includes(text));
    assert.equal(nameLines.length, 2);
    assert.ok(nameLines.every(({ font }) => sizeKey === '38x25' ? /(?:16|14)px/.test(font) : /(?:12|10)px/.test(font)));
    const lastNameLine = nameLines[nameLines.length - 1];
    const nameLineHeight = Math.ceil(Number(lastNameLine.font.match(/(\d+)px/)[1]) * 1.1);
    assert.ok(layout.barcodeY - (lastNameLine.y + nameLineHeight / 2) >= 6);
    const barcodeNumber = rendered.texts.find(({ text }) => text === 'PB123456');
    assert.ok(
      barcodeNumber.y - (sizeKey === '38x25' ? 14 : 10) / 2
        - (layout.barcodeY + layout.barcodeHeight) >= 4,
    );
    if (layout.price) assert.ok(rendered.height - (layout.priceY + layout.price.height) >= 10);
    const shopName = rendered.texts.find(({ text }) => text === 'PureBazar');
    assert.match(shopName.font, sizeKey === '38x25' ? /18px/ : /12px/);
    assert.match(barcodeNumber.font, sizeKey === '38x25' ? /14px/ : /10px/);
  }
});

test('original and current price form one centred row inside both label sizes', () => {
  for (const sizeKey of ['38x25', '32x18']) {
    const rendered = renderBluetoothTestLabel({
      name: 'Sample',
      barcode: 'PB123456',
      price: '2650.00',
      originalPrice: '3180.00',
    }, 'price', sizeKey);
    const { layout } = rendered.result;
    const original = rendered.texts.find(({ text }) => text === 'BDT 3180.00');
    const current = rendered.texts.find(({ text }) => text === 'BDT 2650.00');
    const barcodeNumber = rendered.texts.find(({ text }) => text === 'PB123456');
    const originalSize = Number(original.font.match(/(\d+)px/)[1]);
    const currentSize = Number(current.font.match(/(\d+)px/)[1]);
    const originalWidth = original.text.length * originalSize * 0.5;
    const currentWidth = current.text.length * currentSize * 0.5;
    const left = original.x - originalWidth / 2;
    const right = current.x + currentWidth / 2;

    assert.ok(left >= 12);
    assert.ok(right <= rendered.width - 12);
    assert.equal((left + right) / 2, rendered.width / 2);
    assert.match(original.font, /700 18px/);
    assert.match(current.font, sizeKey === '38x25' ? /700 24px/ : /700 16px/);
    assert.ok(rendered.texts.every(({ text }) => !text.includes('/')));
    assert.ok(layout.priceY - (barcodeNumber.y + (sizeKey === '38x25' ? 14 : 10) / 2) >= 6);
    assert.ok(rendered.height - (layout.priceY + layout.price.height) >= 10);
  }
});

test('original-price strikethrough is a solid 2-dot line across the original text', () => {
  const rendered = renderBluetoothTestLabel({
    name: 'Sample',
    barcode: 'PB123456',
    price: '2650.00',
    originalPrice: '3180.00',
  }, 'price', '38x25');
  const original = rendered.texts.find(({ text }) => text === 'BDT 3180.00');
  const originalSize = Number(original.font.match(/(\d+)px/)[1]);
  const originalWidth = original.text.length * originalSize * 0.5;
  const line = rendered.rectangles.find(({ height, width }) => height === 2 && width === originalWidth);

  assert.ok(line);
  assert.equal(line.x, original.x - originalWidth / 2);
  const row = Math.floor(line.y);
  for (let x = Math.floor(line.x); x < Math.ceil(line.x + line.width); x += 1) {
    assert.equal(rendered.pixels[(row * rendered.width + x) * 4], 0);
  }
});

test('wide original-price rows retain readable bold text and reduce current-price size to fit', () => {
  const rendered = renderBluetoothTestLabel({
    name: 'Sample',
    barcode: 'PB123456',
    price: '9999999999',
    originalPrice: '99999999999',
  }, 'price', '38x25');
  const original = rendered.texts.find(({ text }) => text === 'BDT 99999999999');
  const current = rendered.texts.find(({ text }) => text === 'BDT 9999999999');

  assert.match(original.font, /700 18px/);
  assert.match(current.font, /700 18px/);
});

test('price without an original prints only a centred 26px bold current price', () => {
  const rendered = renderBluetoothTestLabel({
    name: 'Sample',
    barcode: 'PB123456',
    price: '2650.00',
  }, 'price', '38x25');
  const prices = rendered.texts.filter(({ text }) => text.startsWith('BDT '));

  assert.equal(prices.length, 1);
  assert.equal(prices[0].text, 'BDT 2650.00');
  assert.match(prices[0].font, /700 26px/);
  assert.equal(prices[0].x, rendered.width / 2);
});
