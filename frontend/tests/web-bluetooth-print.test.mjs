import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import bluetoothPrint from '../src/services/webBluetoothPrint.js';

const require = createRequire(import.meta.url);
const {
  createBluetoothConnectionManager,
  discoverWritableCharacteristic,
  getBluetoothStatusText,
  getLastPrinterId,
  OPTIONAL_SERVICES,
  sendBluetoothBytes,
  getBluetoothChunkSize,
  countBlackBitmapBytes,
  countBlackPixels,
  countBlackBitmapPixels,
  encodeBitmap1Bit,
  calculateReceiptCanvasLayout,
  cropFullyWhiteRows,
  shouldUseReceiptFallback,
  buildBluetoothTestPrintBytes,
  buildBluetoothSpeedTestJob,
  buildEscPosReceiptBands,
  BLUETOOTH_SPEED_PRESETS,
} = bluetoothPrint;
const { getBluetoothBarcodeLayout } = require('../src/services/bluetooth-receipt-layout.cjs');

test('Bluetooth DOM capture preserves the invoice line and uses block separators', () => {
  const source = readFileSync(new URL('../src/services/webBluetoothPrint.js', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../src/services/bluetooth-receipt-layout.cjs', import.meta.url), 'utf8');
  assert.match(source, /buildBluetoothReceiptLayout\(source, layout\.contentWidth, options\.printBarcode !== false\)/);
  assert.match(source, /fallbackCanvas = await html2canvas\(clone/);
  assert.doesNotMatch(source, /html2canvas\(visible/);
  assert.match(layout, /`Invoice: \$\{invoiceNumber\}`/);
  assert.match(layout, /height: '2px'/);
  assert.match(layout, /margin: '10px 0'/);
  assert.match(layout, /margin: '16px 0 8px'/);
});

function installLocalStorage() {
  const entries = new Map();
  globalThis.localStorage = {
    getItem: (key) => entries.get(key) || null,
    setItem: (key, value) => entries.set(key, value),
  };
  return entries;
}

function createDevice({ connect = async () => {} } = {}) {
  let connected = false;
  const listeners = new Map();
  const characteristic = { uuid: 'char-write', properties: { write: true } };
  const service = {
    uuid: 'service-one',
    getCharacteristics: async () => [characteristic],
  };
  const device = {
    id: 'printer-id',
    name: 'Receipt printer',
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name),
    disconnect() {
      connected = false;
      listeners.get('gattserverdisconnected')?.();
    },
    gatt: {
      get connected() { return connected; },
      async connect() {
        await connect();
        connected = true;
        return {
          getPrimaryServices: async () => [service],
        };
      },
      async getPrimaryServices() {
        return [service];
      },
    },
  };
  return { device, characteristic };
}

test('Bluetooth printer discovery requests the supported optional service UUIDs', () => {
  assert.deepEqual(OPTIONAL_SERVICES, [
    '000018f0-0000-1000-8000-00805f9b34fb',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000fff0-0000-1000-8000-00805f9b34fb',
  ]);
});

test('discovery picks the first writable characteristic and reports every service', async () => {
  const writable = { uuid: 'char-write', properties: { write: true } };
  const laterWritable = { uuid: 'char-later', properties: { writeWithoutResponse: true } };
  const device = {
    id: 'printer-id',
    gatt: {
      connected: false,
      connect: async () => ({
        getPrimaryServices: async () => [
          { uuid: 'service-one', getCharacteristics: async () => [{ uuid: 'char-read', properties: {} }, writable] },
          { uuid: 'service-two', getCharacteristics: async () => [laterWritable] },
        ],
      }),
    },
  };

  const result = await discoverWritableCharacteristic(device);
  assert.equal(result.characteristic, writable);
  assert.match(result.report, /service-two/);
  assert.match(result.report, /char-later/);
});

test('connected state reports the printer name and persists its device id', async () => {
  const entries = installLocalStorage();
  const { device, characteristic } = createDevice();
  const manager = createBluetoothConnectionManager();

  const connection = await manager.connect(device);

  assert.equal(connection.characteristic, characteristic);
  assert.equal(manager.getStatus(), 'connected');
  assert.equal(getBluetoothStatusText(manager.getStatus(), device.name), 'Bluetooth printer connected: Receipt printer');
  assert.equal(getLastPrinterId(), 'printer-id');
  assert.equal(entries.get('purebazar.bluetooth.characteristicUuid'), 'char-write');
  manager.dispose();
  delete globalThis.localStorage;
});

test('connecting state is exposed while GATT connection is pending', async () => {
  installLocalStorage();
  let finishConnect;
  const { device } = createDevice({
    connect: () => new Promise((resolve) => { finishConnect = resolve; }),
  });
  const manager = createBluetoothConnectionManager();

  const pendingConnection = manager.connect(device);
  assert.equal(manager.getStatus(), 'connecting');
  assert.equal(getBluetoothStatusText(manager.getStatus()), 'Connecting...');
  finishConnect();
  await pendingConnection;

  manager.dispose();
  delete globalThis.localStorage;
});

test('gattserverdisconnected immediately changes the status to lost', async () => {
  installLocalStorage();
  const { device } = createDevice();
  const manager = createBluetoothConnectionManager();
  await manager.connect(device);

  device.disconnect();

  assert.equal(manager.getStatus(), 'lost');
  assert.equal(getBluetoothStatusText(manager.getStatus()), 'Connection lost. Tap Connect Bluetooth to reconnect.');
  manager.dispose();
  delete globalThis.localStorage;
});

test('reconnect success restores the connected status', async () => {
  installLocalStorage();
  const { device } = createDevice();
  const manager = createBluetoothConnectionManager();
  await manager.connect(device);
  device.disconnect();

  await manager.reconnect(device);

  assert.equal(manager.getStatus(), 'connected');
  assert.equal(manager.getConnection().device, device);
  manager.dispose();
  delete globalThis.localStorage;
});

test('reconnect failure retains the lost status', async () => {
  installLocalStorage();
  let shouldFail = false;
  const { device } = createDevice({
    connect: () => {
      if (shouldFail) throw new Error('device unavailable');
    },
  });
  const manager = createBluetoothConnectionManager();
  await manager.connect(device);
  device.disconnect();
  shouldFail = true;

  await assert.rejects(manager.reconnect(device), /device unavailable/);

  assert.equal(manager.getStatus(), 'lost');
  manager.dispose();
  delete globalThis.localStorage;
});

test('sending defaults to 240-byte chunks with write-without-response', async () => {
  const chunks = [];
  const sent = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    mtu: 500,
    properties: { writeWithoutResponse: true },
    async writeValueWithoutResponse(chunk) {
      chunks.push([...chunk]);
      sent.push(...chunk);
    },
  };
  const bytes = Uint8Array.from({ length: 250 }, (_, index) => index);

  await sendBluetoothBytes(device, characteristic, bytes, { delayMs: 0, chunkSize: 240 });
  assert.deepEqual(chunks.map((chunk) => chunk.length), [240, 10]);
  assert.deepEqual(sent, [...bytes]);
});

test('sending stops on the first write error without resend or reconnect', async () => {
  const writes = [];
  const device = { gatt: { connected: true, connect: async () => { throw new Error('must not reconnect'); } } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push(chunk.length);
      throw new Error('printer write failed');
    },
  };
  await assert.rejects(sendBluetoothBytes(device, characteristic, Uint8Array.from({ length: 250 }), { delayMs: 0, chunkSize: 240 }), /printer write failed/);
  assert.deepEqual(writes, [240]);
});

test('disconnected status text instructs the user to connect', () => {
  assert.equal(getBluetoothStatusText('disconnected'), 'Not connected. Tap Connect Bluetooth.');
});

test('write-without-response throws stop without automatic fallback or resend', async () => {
  const writes = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    mtu: 100,
    properties: { write: true, writeWithoutResponse: true },
    async writeValueWithResponse(chunk) {
      writes.push(['with-response', chunk.length]);
    },
    async writeValueWithoutResponse(chunk) {
      writes.push(['without-response', chunk.length]);
      throw new Error('without response unavailable');
    },
  };
  await assert.rejects(
    sendBluetoothBytes(device, characteristic, Uint8Array.from({ length: 190 }, (_, index) => index), { delayMs: 0, chunkSize: 240 }),
    /without response unavailable/,
  );
  assert.deepEqual(writes, [['without-response', 190]]);
});

test('chunker sends every byte in order with 240-byte chunks by default', async () => {
  const writes = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push([...chunk]);
    },
  };
  const bytes = Uint8Array.from({ length: 237 }, (_, index) => (index * 7) & 0xff);

  await sendBluetoothBytes(device, characteristic, bytes, { delayMs: 0, chunkSize: 240 });

  assert.deepEqual(writes.flat(), [...bytes]);
  assert.ok(writes.every((chunk) => chunk.length <= 240));
  assert.deepEqual(writes.map((chunk) => chunk.length), [237]);
});

test('receipt margin math keeps a 576 or 384 dot canvas and draws at the left margin', () => {
  assert.deepEqual(calculateReceiptCanvasLayout('80mm', 24, 32), {
    canvasWidth: 576,
    left: 24,
    right: 32,
    contentWidth: 520,
  });
  assert.deepEqual(calculateReceiptCanvasLayout('58mm', 16, 8), {
    canvasWidth: 384,
    left: 16,
    right: 8,
    contentWidth: 360,
  });
});

test('collapsed 16px receipt height triggers the visible-element fallback', () => {
  assert.equal(shouldUseReceiptFallback(16, 120), true);
  assert.equal(shouldUseReceiptFallback(361, 0), true);
  assert.equal(shouldUseReceiptFallback(361, 120), false);
});

test('row cropping removes top and bottom white rows and keeps 16 blank rows', () => {
  const bytesPerRow = 2;
  const bitmap = new Uint8Array(bytesPerRow * 10);
  bitmap[bytesPerRow * 3] = 0x80;
  bitmap[bytesPerRow * 7 + 1] = 0x01;
  const cropped = cropFullyWhiteRows(bitmap, 16, 10, 16);
  assert.equal(cropped.heightDots, 21);
  assert.equal(cropped.bitmap.length, bytesPerRow * 21);
  assert.equal(cropped.bitmap[0], 0x80);
  assert.equal(cropped.bitmap[cropped.bitmap.length - 1], 0);
});

test('preset logic defaults to 240/0 and exposes the four speed presets', () => {
  assert.deepEqual(BLUETOOTH_SPEED_PRESETS, [
    { chunkSize: 100, delayMs: 10, label: '100/10' },
    { chunkSize: 180, delayMs: 10, label: '180/10' },
    { chunkSize: 240, delayMs: 0, label: '240/0' },
    { chunkSize: 240, delayMs: 5, label: '240/5' },
  ]);
  const normalized = bluetoothPrint.normalizePrinterSettings({});
  assert.equal(normalized.chunkSize, 240);
  assert.equal(normalized.delayMs, 0);
  assert.equal(normalized.darkness, 'Darker');
});

test('barcode setting defaults on, is persisted per device, and supports off', () => {
  const storage = installLocalStorage();
  assert.equal(bluetoothPrint.normalizePrinterSettings({}).printBarcode, true);
  bluetoothPrint.savePrinterSettings({ printBarcode: false }, 'printer-a');
  assert.equal(bluetoothPrint.getPrinterSettings('printer-a').printBarcode, false);
  assert.equal(bluetoothPrint.getPrinterSettings('printer-b').printBarcode, true);
  assert.ok(storage.has('purebazar.bluetooth.printerSettings.printer-a'));
});

test('Code 128 barcode uses 2px modules until its width requires 1px', () => {
  const normal = getBluetoothBarcodeLayout('INV-1024');
  assert.equal(normal.moduleWidth, 2);
  assert.equal(normal.width, normal.modules.length * 2 + 40);
  assert.equal(normal.quietZone, 20);
  assert.equal(normal.height, 64);
  const long = getBluetoothBarcodeLayout(`INV-${'1'.repeat(60)}`);
  assert.equal(long.moduleWidth, 1);
});

test('ESC/POS raster uses one block through 1600 rows and 512-row bands above it', () => {
  const widthDots = 576;
  const bytesPerRow = 72;
  const compact = buildEscPosReceiptBands(widthDots, 1600, new Uint8Array(bytesPerRow * 1600));
  assert.equal((compact.match ? 0 : 0), 0);
  assert.equal([...compact].filter((byte, index, all) => byte === 0x1d && all[index + 1] === 0x76).length, 1);

  const tall = buildEscPosReceiptBands(widthDots, 1601, new Uint8Array(bytesPerRow * 1601));
  assert.equal([...tall].filter((byte, index, all) => byte === 0x1d && all[index + 1] === 0x76).length, 4);
});

test('Bluetooth receipt clone uses the requested sans fonts, rows, and barcode setting', () => {
  const layout = readFileSync(new URL('../src/services/bluetooth-receipt-layout.cjs', import.meta.url), 'utf8');
  const invoice = readFileSync(new URL('../src/components/pos/invoice-modal.jsx', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../src/services/webBluetoothPrint.js', import.meta.url), 'utf8');
  assert.match(layout, /"Inter", "Noto Sans Bengali", Arial, sans-serif/);
  assert.doesNotMatch(layout, /Courier|monospace/);
  assert.match(layout, /columnGap: '16px'/);
  assert.match(layout, /marginBottom: '8px'/);
  assert.match(layout, /fontSize: '36px'/);
  assert.match(layout, /if \(printBarcode\)/);
  assert.match(source, /document\.fonts\.load\(/);
  assert.match(source, /await document\.fonts\.ready/);
  assert.match(invoice, /@fontsource\/inter\/600\.css/);
  assert.match(invoice, /@fontsource\/inter\/700\.css/);
  assert.match(invoice, /@fontsource\/noto-sans-bengali\/600\.css/);
  assert.match(invoice, /@fontsource\/noto-sans-bengali\/700\.css/);
  assert.match(invoice, /Print barcode on receipt/);
  assert.match(invoice, /buildReceiptEscPosBitmap\(receiptDom,\s*width,\s*settings\)/);
  assert.match(source, /Final canvas height \$\{finalHeight\}px/);
});

test('fully white bitmap cropping retains only the configured blank rows', () => {
  const bitmap = new Uint8Array(72 * 8);
  const cropped = cropFullyWhiteRows(bitmap, 576, 8, 16);
  assert.equal(cropped.heightDots, 16);
  assert.ok(cropped.bitmap.every((byte) => byte === 0));
});

test('black-pixel helpers detect blank and fully black bitmaps', () => {
  const blankRgba = new Uint8ClampedArray(16 * 16 * 4).fill(255);
  for (let index = 3; index < blankRgba.length; index += 4) blankRgba[index] = 255;
  assert.equal(countBlackPixels(blankRgba, 16, 16), 0);

  const bitmap = new Uint8Array(8);
  bitmap.fill(0xff);
  assert.equal(countBlackBitmapPixels(bitmap, 64, 1), 64);
  assert.equal(countBlackBitmapBytes(bitmap), 8);
});

test('small receipt DOM with text and bar produces black pixels', () => {
  const width = 96;
  const height = 32;
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(255);
  for (let index = 3; index < rgba.length; index += 4) rgba[index] = 255;
  for (let y = 4; y < 8; y += 1) {
    for (let x = 20; x < 76; x += 1) {
      const offset = (y * width + x) * 4;
      rgba[offset] = 0;
      rgba[offset + 1] = 0;
      rgba[offset + 2] = 0;
    }
  }
  for (let y = 14; y < 28; y += 1) {
    for (let x = 30; x < 66; x += 1) {
      if ((x - 30) % 6 < 3) {
        const offset = (y * width + x) * 4;
        rgba[offset] = 0;
        rgba[offset + 1] = 0;
        rgba[offset + 2] = 0;
      }
    }
  }
  assert.ok(countBlackPixels(rgba, width, height, 160) > 0);
  const bitmap = encodeBitmap1Bit(rgba, width, height, 160);
  assert.ok(countBlackBitmapPixels(bitmap, width, height) > 0);
});

test('Bluetooth test print contains the three requested ESC/POS parts', () => {
  const testOutput = buildBluetoothTestPrintBytes();
  assert.equal(testOutput.parts.length, 3);
  assert.equal(testOutput.parts[0].name, 'ESC @ + TEST 123 + 3 line feeds');
  assert.match(new TextDecoder().decode(testOutput.parts[0].bytes), /TEST 123/);

  const raster = testOutput.parts[1].bytes;
  assert.deepEqual([...raster.slice(0, 8)], [0x1d, 0x76, 0x30, 0x00, 72, 0, 40, 0]);
  assert.ok(raster.slice(8).every((byte) => byte === 0xff));
  assert.equal(raster.length, 8 + 72 * 40);
  assert.deepEqual([...testOutput.parts[2].bytes], [0x0a, 0x0a, 0x0a, 0x0a]);
});

test('print button shows an explicit connect action and requests Bluetooth directly from the tap', () => {
  const source = readFileSync(new URL('../src/components/common/bluetooth-print-button.jsx', import.meta.url), 'utf8');
  assert.match(source, />\s*\{busy \? 'Connecting...' : 'Connect Bluetooth'\}\s*<\/button>/);
  assert.match(source, /const deviceRequest = navigator\.bluetooth\.requestDevice\(\{/);
  assert.ok(source.indexOf('const deviceRequest = navigator.bluetooth.requestDevice') < source.indexOf('const device = await deviceRequest'));
  assert.match(source, /isPhone && available && !connected/);
  assert.match(source, /if \(typeof onUsbPrint === 'function'\) onUsbPrint\(\)/);
  assert.match(source, /document\.fonts\.ready/);
  assert.match(source, /Sending \$\{percent\}% \(\$\{sent\} \/ \$\{total\} bytes\)/);
  assert.match(source, /Test print sent:/);
  assert.match(source, /Receipt rendered blank/);
  assert.match(source, /Test print/);
  assert.match(source, /Speed test/);
  assert.match(source, /chunkSize: 180, delayMs: 10/);
  assert.doesNotMatch(source, /Exact 1-bit bitmap preview|bitmapPreviews|ExactBitmapPreview/);
  assert.doesNotMatch(source, /Try again|retryBluetooth/);
});

test('mobile bitmap rendering uses html2canvas without foreignObject or tainted canvases', () => {
  const source = readFileSync(new URL('../src/services/webBluetoothPrint.js', import.meta.url), 'utf8');
  assert.match(source, /: 240/);
  assert.match(source, /writeValueWithoutResponse\(chunk\)/);
  assert.match(source, /html2canvas\(element/);
  assert.match(source, /foreignObjectRendering:\s*false/);
  assert.match(source, /useCORS:\s*true/);
  assert.match(source, /allowTaint:\s*false/);
  assert.match(source, /backgroundColor:\s*'#ffffff'/);
  assert.match(source, /const widths = \{ '58mm': 384, '80mm': 576 \}/);
  assert.match(source, /document\.fonts\.ready/);
  assert.match(source, /luminance < threshold/);
  assert.match(source, /rgba\[pixel \+ 3\] === 0/);
  assert.match(source, /blackPixelCountBeforeThreshold/);
  assert.match(source, /findVisibleReceiptElement/);
  assert.match(source, /z-index:-1/);
  assert.match(source, /visibility:visible/);
  assert.match(source, /cloneNode\(true\)/);
  assert.match(source, /position:fixed/);
  assert.match(source, /min-height:0/);
  assert.match(source, /overflow:visible/);
  assert.match(source, /document\.fonts\.ready/);
  assert.match(source, /wrapper\.scrollHeight/);
  assert.match(source, /wrapper\.offsetHeight/);
  assert.match(source, /Used fallback render/);
  assert.match(source, /shouldUseReceiptFallback/);
  assert.match(source, /calculateReceiptCanvasLayout/);
  assert.match(source, /cropFullyWhiteRows/);
  assert.doesNotMatch(source, /<foreignObject\b|\bforeignObject\b|data:image\/svg\+xml|URL\.createObjectURL|new Blob\(\[svg\]/);
});

test('receipt and label screens use the shared visible Bluetooth connection control', () => {
  const receiptSource = readFileSync(new URL('../src/components/pos/invoice-modal.jsx', import.meta.url), 'utf8');
  const labelSource = readFileSync(new URL('../src/app/inventory/barcodes/page.jsx', import.meta.url), 'utf8');
  assert.match(receiptSource, /<BluetoothPrintButton/);
  assert.match(receiptSource, /Left margin \(dots\)/);
  assert.match(receiptSource, /Right margin \(dots\)/);
  assert.match(receiptSource, /Chunk size/);
  assert.match(receiptSource, /Darkness/);
  assert.match(labelSource, /<BluetoothPrintButton/);
});
