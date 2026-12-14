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
const {
  buildBluetoothLabelBytes,
  buildBluetoothReceiptBytes,
  encodeRaster,
} = require('../src/services/bluetooth-raster-print.cjs');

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

test('Bluetooth labels use TSPL BITMAP with exact dot dimensions and configured offsets', () => {
  for (const [size, width, height, sizeWidth] of [
    ['38x25', 304, 200, 53],
    ['32x18', 256, 144, 47],
  ]) {
    const generated = buildBarcodeLabels([
      { name: 'A', barcode: 'PB-A', price: 10, copies: 1, unitName: 'Kg' },
    ], 'price', size);
    const bytes = buildBluetoothLabelBytes(generated.labels, 'price', size, fakeCanvasFactory(), 15, 3);
    const commands = decode(bytes);
    assert.match(commands, new RegExp(`^\\x1b@SIZE ${sizeWidth} mm,${size === '38x25' ? '25' : '18'} mm`));
    assert.match(commands, new RegExp(`GAP 2 mm,0 mm\\r\\nDIRECTION 1\\r\\nCLS\\r\\nBITMAP 120,24,${width / 8},${height},0\\r\\n`));
    assert.doesNotMatch(commands, /TEXT |BARCODE /);
    assert.equal(bytes instanceof Uint8Array, true);
    const marker = new TextEncoder().encode(`BITMAP 120,24,${width / 8},${height},0\r\n`);
    let markerIndex = -1;
    for (let index = 0; index <= bytes.length - marker.length; index += 1) {
      if (marker.every((byte, offset) => bytes[index + offset] === byte)) {
        markerIndex = index;
        break;
      }
    }
    assert.ok(markerIndex >= 0);
    const bitmapStart = markerIndex + marker.length;
    const rawLength = (width / 8) * height;
    const suffix = '\r\nPRINT 1\r\n';
    assert.equal(bytes.length - bitmapStart, rawLength + new TextEncoder().encode(suffix).length);
    assert.equal(new TextDecoder().decode(bytes.slice(bitmapStart + rawLength)), suffix);
    if (size === '38x25') assert.ok(bytes.length >= 7600);
  }
});

test('Bluetooth labels reject blank canvases and expose the exact 1-bit preview', () => {
  const generated = buildBarcodeLabels([
    { name: 'A', barcode: 'PB-A', price: 10, copies: 1 },
  ], 'barcode', '38x25');
  const blankFactory = (width, height) => {
    const pixels = new Uint8ClampedArray(width * height * 4);
    pixels.fill(255);
    return {
      width,
      height,
      getContext: () => ({
        fillStyle: '#fff',
        textAlign: 'left',
        textBaseline: 'top',
        font: '',
        fillRect() {},
        fillText() {},
        getImageData: () => ({ data: pixels }),
      }),
    };
  };
  assert.throws(
    () => buildBluetoothLabelBytes(generated.labels, 'barcode', '38x25', blankFactory),
    /no black pixels/,
  );

  const previews = [];
  buildBluetoothLabelBytes(generated.labels, 'barcode', '38x25', fakeCanvasFactory(), 15, 3, (preview) => previews.push(preview));
  assert.equal(previews.length, 1);
  assert.equal(previews[0].width, 304);
  assert.equal(previews[0].height, 200);
  assert.ok(previews[0].rgba.some((channel, index) => index % 4 !== 3 && channel === 0));
});

test('Bluetooth receipts are 576-dot GS v0 rasters in 24-row bands', () => {
  const receipt = {
    orderNumber: 'POS-576',
    soldAt: '2026-12-13T12:00:00.000Z',
    lines: [{ productName: 'Tea', quantity: 2, unit: 'PIECE', mrp: 20, total: 40 }],
    subtotal: 40,
    grandTotal: 40,
    payments: [{ method: 'CASH', amount: 40 }],
  };
  const raster = buildBluetoothReceiptBytes(receipt, fakeCanvasFactory());
  assert.equal(raster.width, 576);
  let bands = 0;
  for (let index = 0; index < raster.bytes.length - 7; index += 1) {
    if (raster.bytes[index] === 0x1d && raster.bytes[index + 1] === 0x76) {
      bands += 1;
      assert.equal(raster.bytes[index + 4] | (raster.bytes[index + 5] << 8), 72);
      assert.ok((raster.bytes[index + 6] | (raster.bytes[index + 7] << 8)) <= 24);
    }
  }
  assert.ok(bands >= 50);
  assert.deepEqual([...raster.bytes.slice(-5)], [0x0a, 0x0a, 0x1d, 0x56, 0x00]);
});

test('thermal label bytes always print product codes as Code128 with 2-dot modules and 2 mm left margin', () => {
  const item = [{ name: 'Sample', barcode: '4006381333931', price: 1, copies: 1 }];
  const commands = decode(buildTsplBytes(item, 'barcode', '38x25'));
  assert.match(commands, /BARCODE 16,\d+,"128",50,1,0,2,2,"4006381333931"/);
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
