import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildTsplBytes } = require('../src/services/barcodeEngine.js');
const { buildReceiptEscPosRaster } = require('../src/services/receipt-escpos.cjs');

function decode(bytes) {
  return new TextDecoder().decode(bytes);
}

function fakeCanvasFactory() {
  const factory = (width, height) => {
    const pixels = new Uint8ClampedArray(width * height * 4);
    const drawnText = [];
    const context = {
      fillStyle: '#000',
      textAlign: 'left',
      font: '',
      textBaseline: '',
      fillRect(x, y, rectWidth, rectHeight) {
        for (let row = y; row < y + rectHeight; row += 1) {
          for (let column = x; column < x + rectWidth; column += 1) {
            const offset = (row * width + column) * 4;
            pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = this.fillStyle === '#fff' ? 255 : 0;
            pixels[offset + 3] = 255;
          }
        }
      },
      fillText(text, x, y) {
        if (!text) return;
        drawnText.push(text);
        Array.from(text).forEach((_, index) => {
          const offset = (Math.max(0, Math.floor(y)) * width + Math.max(0, Math.floor(x) + index)) * 4;
          if (offset >= pixels.length) return;
          pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
          pixels[offset + 3] = 255;
        });
      },
      getImageData() {
        return { data: pixels };
      },
    };
    factory.lastCanvas = { width, height, drawnText, getContext: () => context };
    return factory.lastCanvas;
  };
  return factory;
}

test('TSPL byte batches keep item order and print exactly the requested copies', () => {
  const commands = decode(buildTsplBytes([
    { name: 'A', barcode: 'PB-A', price: 10, copies: 10 },
    { name: 'B', barcode: 'PB-B', price: 20, copies: 5 },
  ], 'price', '38x25'));
  const printLines = commands.match(/^PRINT \d+,1$/gm);

  assert.deepEqual(printLines, ['PRINT 10,1', 'PRINT 5,1']);
  assert.equal(printLines.reduce((sum, line) => sum + Number(line.match(/\d+/)[0]), 0), 15);
  assert.ok(commands.indexOf('"A"') < commands.indexOf('"B"'));
  assert.match(commands, /^SIZE 38 mm,25 mm\r\nGAP /);
  assert.match(commands, /\r\nDIRECTION 1\r\nCLS\r\nBARCODE /);
  assert.match(commands, /\r\nTEXT /);
});

test('TSPL uses the configured dimensions for both supported thermal labels', () => {
  const item = [{ name: 'Sample', barcode: 'PB-1', price: 1, copies: 1 }];
  assert.match(decode(buildTsplBytes(item, 'price', '38x25')), /^SIZE 38 mm,25 mm/);
  assert.match(decode(buildTsplBytes(item, 'price', '32x18')), /^SIZE 32 mm,18 mm/);
});

test('receipt raster uses the requested 384- or 576-dot width', () => {
  const receipt = { orderNumber: 'POS-1', lines: [], payments: [], grandTotal: 0 };
  const canvasFactory = fakeCanvasFactory();
  const narrow = buildReceiptEscPosRaster(receipt, '58mm', canvasFactory);
  const wide = buildReceiptEscPosRaster(receipt, '80mm', canvasFactory);
  assert.equal(narrow.width, 384);
  assert.equal((narrow.bytes[4] | (narrow.bytes[5] << 8)) * 8, 384);
  assert.equal(wide.width, 576);
  assert.equal((wide.bytes[4] | (wide.bytes[5] << 8)) * 8, 576);
});

test('Bengali receipt text produces raster bytes split into at most 128-row bands', () => {
  const receipt = {
    orderNumber: 'POS-2',
    lines: [{ productName: 'অফি সে ফো নে র পরী ক্ষা', quantity: 1, unit: 'PIECE', mrp: 10, total: 10 }],
    payments: [],
    subtotal: 10,
    grandTotal: 10,
  };
  const canvasFactory = fakeCanvasFactory();
  const raster = buildReceiptEscPosRaster(receipt, '58mm', canvasFactory);
  const commands = [];
  for (let offset = 0; offset < raster.bytes.length;) {
    assert.deepEqual([...raster.bytes.slice(offset, offset + 4)], [0x1d, 0x76, 0x30, 0x00]);
    const rows = raster.bytes[offset + 6] | (raster.bytes[offset + 7] << 8);
    const rowBytes = raster.bytes[offset + 4] | (raster.bytes[offset + 5] << 8);
    commands.push(rows);
    offset += 8 + rows * rowBytes;
  }
  assert.ok(canvasFactory.lastCanvas.drawnText.includes('অফি সে ফো নে র পরী ক্ষা'));
  assert.ok(raster.bytes.length > 8);
  assert.ok(raster.bytes.slice(8).some((byte) => byte !== 0));
  assert.ok(commands.every((rows) => rows > 0 && rows <= 128));
});
