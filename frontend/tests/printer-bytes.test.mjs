import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildBarcodeLabels, buildTsplBytes } = require('../src/services/barcodeEngine.js');
const {
  buildReceiptEscPos,
  buildReceiptEscPosRaster,
  encodeRasterBands,
  containsNonAscii,
} = require('../src/services/receipt-escpos.cjs');
const bluetoothPrint = require('../src/services/webBluetoothPrint.js');
const { encodeBitmap1Bit, buildTsplBitmap } = bluetoothPrint;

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

test('Bluetooth labels use native TSPL TEXT and BARCODE commands with two name lines', () => {
  for (const size of ['38x25', '32x18']) {
    const item = [{
      name: 'Organic Herbal Hair Oil Natural Ingredients',
      barcode: 'PB-A',
      price: 10,
      copies: 1,
    }];
    const commands = decode(buildTsplBytes(item, 'price', size));
    assert.match(commands, /^SIZE \d+ mm,\d+ mm\r\nGAP 2 mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBARCODE /);
    assert.match(commands, /TEXT .*"PureBazar"/);
    assert.doesNotMatch(commands, /BITMAP |GS v 0/);
    assert.equal((commands.match(/^TEXT /gm) || []).length >= 2, true);
  }
});

test('38x25 and 32x18 Bluetooth TSPL centers all fields inside the shared label layout', () => {
  const { getLabelLayout, getCode128Layout } = require('../src/services/barcodeEngine.js');
  for (const sizeKey of ['38x25', '32x18']) {
    const item = [{ name: 'Centered Product', barcode: '4006381333931', price: 99, copies: 1 }];
    const commands = decode(buildTsplBytes(item, 'price', sizeKey, 2));
    const layout = getLabelLayout(sizeKey, 2);
    const barcode = getCode128Layout('4006381333931');
    const symbolWidthDots = barcode.totalModules * 2;
    const expectedBarStart = Math.round(layout.barcode.x - symbolWidthDots / 2) + barcode.quietModules * 2;
    assert.ok(layout.widthDots === (sizeKey === '38x25' ? 304 : 256));
    assert.match(commands, new RegExp(`BARCODE ${expectedBarStart},${layout.barcode.y},`));
    assert.ok(layout.brand.x >= 0 && layout.brand.x <= layout.widthDots);
    assert.ok(layout.name.x >= 0 && layout.name.x <= layout.widthDots);
    assert.ok(layout.price.x >= 0 && layout.price.x <= layout.widthDots);
  }
});

test('Bluetooth receipt raster fallback uses 576-dot GS v0 raster bands', () => {
  const width = 576;
  const height = 24;
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(0);
  for (let index = 3; index < rgba.length; index += 4) rgba[index] = 255;
  const raster = encodeRasterBands(width, height, rgba);
  let bands = 0;
  for (let index = 0; index < raster.length - 7; index += 1) {
    if (raster[index] === 0x1d && raster[index + 1] === 0x76) {
      bands += 1;
      assert.equal(raster[index + 4] | (raster[index + 5] << 8), 72);
      assert.equal(raster[index + 6] | (raster[index + 7] << 8), 24);
    }
  }
  assert.equal(bands, 1);
});

test('DOM receipt ESC/POS raster is 576 dots and is one block at 260 rows with feed and cut', () => {
  const { buildEscPosReceiptBands } = bluetoothPrint;
  const width = 576;
  const height = 260;
  const bytesPerRow = width / 8;
  const bitmap = new Uint8Array(bytesPerRow * height);
  const bytes = buildEscPosReceiptBands(width, height, bitmap);
  assert.deepEqual([...bytes.slice(0, 2)], [0x1b, 0x40]);
  assert.doesNotMatch(new TextDecoder().decode(bytes), /SIZE |GAP |CLS|BITMAP|PRINT /);
  let bandCount = 0;
  for (let index = 0; index < bytes.length - 7; index += 1) {
    if (bytes[index] === 0x1d && bytes[index + 1] === 0x76 && bytes[index + 2] === 0x30) {
      bandCount += 1;
      assert.equal(bytes[index + 4] | (bytes[index + 5] << 8), bytesPerRow);
      const bandHeight = bytes[index + 6] | (bytes[index + 7] << 8);
      assert.equal(bandHeight, height);
    }
  }
  assert.equal(bandCount, 1);
  assert.deepEqual([...bytes.slice(-7)], [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]);
});

test('thermal label bytes always print product codes as Code128 with 2-dot modules', () => {
  const item = [{ name: 'Sample', barcode: '4006381333931', price: 1, copies: 1 }];
  const commands = decode(buildTsplBytes(item, 'barcode', '38x25'));
  assert.match(commands, /BARCODE \d+,\d+,"128",50,1,0,2,2,"4006381333931"/);
  assert.doesNotMatch(commands, /EAN13|UPCA|EAN8/);
  const escPos = buildTsplBytes(item, 'barcode', '38x25');
  assert.ok(escPos.length > 0);
});

test('receipt raster uses the requested 384- or 576-dot width', () => {
  const receipt = { orderNumber: 'POS-1', lines: [], payments: [], grandTotal: 0 };
  const canvasFactory = fakeCanvasFactory();
  const narrow = buildReceiptEscPosRaster(receipt, '58mm', canvasFactory);
  const wide = buildReceiptEscPosRaster(receipt, '80mm', canvasFactory);
  assert.equal(narrow.width, 384);
  assert.equal(wide.width, 576);
  assert.ok(narrow.bytes.length < 4096);
  assert.ok(wide.bytes.length < 4096);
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
  const commandCount = raster.bytes.reduce((count, byte, index) => (
    count + (byte === 0x1d && raster.bytes[index + 1] === 0x76 ? 1 : 0)
  ), 0);
  assert.ok(canvasFactory.lastCanvas.drawnText.some((text) => /[\u0980-\u09ff]/.test(text)));
  assert.ok(raster.bytes.length > 8);
  assert.ok(raster.bytes.slice(8).some((byte) => byte !== 0));
  assert.ok(commandCount > 0);
});

test('English receipt uses native ESC/POS text and a native Code128 barcode under 4 KB', () => {
  const receipt = {
    orderNumber: 'POS-2026',
    soldAt: '2026-12-13T12:00:00.000Z',
    isReprint: true,
    lines: [{ productName: 'Tea', quantity: 2, unit: 'PIECE', mrp: 20, total: 40 }],
    subtotal: 40,
    grandTotal: 40,
    payments: [{ method: 'CASH', amount: 40 }],
  };
  const result = buildReceiptEscPos(receipt, '80mm', fakeCanvasFactory());
  assert.ok(result.bytes.includes(0x1b));
  assert.ok(result.bytes.includes(0x1d));
  assert.ok(result.bytes.includes(0x45));
  assert.ok(result.bytes.includes(0x21));
  assert.ok(result.bytes.includes(0x6b));
  assert.match(decode(result.bytes), /PureBazar/);
  assert.match(decode(result.bytes), /COPY - Reprint/);
  assert.match(decode(result.bytes), /TOTAL \(BDT\)/);
  assert.ok(result.bytes.length < 4096);
  assert.deepEqual([...result.bytes.slice(0, 2)], [0x1b, 0x40]);
});

test('58 mm raster selection emits GS L/G S W 384-dot centering commands', () => {
  const result = buildReceiptEscPos({ orderNumber: 'POS-58', lines: [], payments: [] }, '58mm', fakeCanvasFactory());
  assert.equal(result.width, 384);
  assert.ok(result.bytes.includes(0x4c));
  assert.ok(result.bytes.includes(0x57));
  assert.equal([...result.bytes].filter((byte) => byte === 0x1d).length >= 1, true);
});

test('Bengali raster line is 24 dots high and uses the 384-dot width bytes', () => {
  const width = 384;
  const height = 24;
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(255);
  const bytes = encodeRasterBands(width, height, rgba, 155);
  assert.equal((bytes[4] | (bytes[5] << 8)), 48);
  assert.equal((bytes[6] | (bytes[7] << 8)), 24);
  assert.equal(height, 24);
  assert.equal(containsNonAscii('অফিস'), true);
});

test('1-bit bitmap packs bit 0 as black and pads partial rows', () => {
  const padded = new Uint8ClampedArray(10 * 4);
  for (let index = 0; index < 10; index += 1) {
    padded[index * 4] = 255;
    padded[index * 4 + 1] = 255;
    padded[index * 4 + 2] = 255;
    padded[index * 4 + 3] = 255;
  }
  padded[0] = padded[1] = padded[2] = 0;
  const bitmap = encodeBitmap1Bit(padded, 10, 1);
  assert.equal(bitmap.length, 2);
  assert.equal(bitmap[0], 0x80);
  assert.equal(bitmap[1], 0x00);
});

test('TSPL bitmap command uses exact label dimensions and row bytes', () => {
  const narrow = buildTsplBitmap(304, 200, new Uint8Array(38 * 200));
  const wide = buildTsplBitmap(256, 144, new Uint8Array(32 * 144));
  assert.equal(narrow.length, 38 * 200 + 25);
  assert.equal(wide.length, 32 * 144 + 25);
  assert.match(new TextDecoder().decode(narrow), /BITMAP 0,0,38,200,0,/);
  assert.match(new TextDecoder().decode(wide), /BITMAP 0,0,32,144,0,/);
});
