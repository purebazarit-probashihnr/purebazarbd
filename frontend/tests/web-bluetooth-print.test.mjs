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
  sendBluetoothLabelJobs,
  countBlackBitmapBytes,
  countBlackPixels,
  countBlackBitmapPixels,
  encodeBitmap1Bit,
  calculateReceiptCanvasLayout,
  cropFullyWhiteRows,
  shouldUseReceiptFallback,
  buildBluetoothTestPrintBytes,
  buildBluetoothSpeedTestJob,
  buildBluetoothLabelBytes,
  getCenteredLabelBarcodeLayout,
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

test('sending retries a failed chunk up to three times, then stops without reconnect', async () => {
  const writes = [];
  const device = { gatt: { connected: true, connect: async () => { throw new Error('must not reconnect'); } } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push(chunk.length);
      throw new Error('printer write failed');
    },
  };
  await assert.rejects(
    sendBluetoothBytes(device, characteristic, Uint8Array.from({ length: 250 }), { delayMs: 0, chunkSize: 240 }),
    /chunk at byte 0 after 4 attempts: printer write failed/,
  );
  assert.deepEqual(writes, [240, 240, 240, 240]);
});

test('sending resumes with the same chunk after a transient write failure', async () => {
  const writes = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push([...chunk]);
      if (writes.length === 1) throw new Error('temporary write failure');
    },
  };
  const bytes = Uint8Array.from([1, 2, 3]);

  const result = await sendBluetoothBytes(device, characteristic, bytes, { delayMs: 0, chunkSize: 240 });

  assert.deepEqual(writes, [[1, 2, 3], [1, 2, 3]]);
  assert.equal(result.sent, bytes.length);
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
    /chunk at byte 0 after 4 attempts: without response unavailable/,
  );
  assert.deepEqual(writes, Array(4).fill(['without-response', 190]));
});

test('five label jobs are written sequentially with mocked 700ms delays and per-label progress', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writes = [];
  const progress = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push([...chunk]);
    },
  };
  const jobs = Array.from({ length: 5 }, (_, index) => Uint8Array.of(index + 1));
  const sending = sendBluetoothLabelJobs(device, characteristic, jobs, {
    labelDelayMs: 700,
    delayMs: 0,
    onProgress: ({ current, total }) => progress.push(`${current}/${total}`),
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(writes, [[1]]);
  for (let index = 1; index < jobs.length; index += 1) {
    t.mock.timers.tick(700);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(writes.length, index + 1);
  }
  const result = await sending;

  assert.deepEqual(progress, ['1/5', '2/5', '3/5', '4/5', '5/5']);
  assert.equal(result.sent, 5);
  assert.equal(result.total, 5);
});

test('label job errors report the number of labels sent before stopping', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writes = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push(chunk[0]);
      if (chunk[0] === 2) throw new Error('printer unavailable');
    },
  };
  const sending = sendBluetoothLabelJobs(device, characteristic, [Uint8Array.of(1), Uint8Array.of(2)], {
    labelDelayMs: 300,
    delayMs: 0,
  });
  const failed = assert.rejects(sending, /Printing stopped after 1\/2 labels were sent: Bluetooth write failed/);

  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(300);
  await new Promise((resolve) => setImmediate(resolve));
  await failed;
  assert.deepEqual(writes, [1, 2, 2, 2, 2]);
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
  assert.equal(normalized.labelDelayMs, 700);
  assert.equal(bluetoothPrint.normalizePrinterSettings({ labelDelayMs: 100 }).labelDelayMs, 300);
  assert.equal(normalized.darkness, 'Darker');
});

test('label delay setting is saved per printer and normalized to at least 300ms', () => {
  installLocalStorage();
  bluetoothPrint.savePrinterSettings({ labelDelayMs: 450 }, 'label-printer-a');
  bluetoothPrint.savePrinterSettings({ labelDelayMs: 200 }, 'label-printer-b');

  assert.equal(bluetoothPrint.getPrinterSettings('label-printer-a').labelDelayMs, 450);
  assert.equal(bluetoothPrint.getPrinterSettings('label-printer-b').labelDelayMs, 300);
  assert.equal(bluetoothPrint.getPrinterSettings('label-printer-c').labelDelayMs, 700);
});

test('barcode setting defaults on, is persisted per device, and supports off', () => {
  const storage = installLocalStorage();
  assert.equal(bluetoothPrint.normalizePrinterSettings({}).printBarcode, true);
  bluetoothPrint.savePrinterSettings({ printBarcode: false }, 'printer-a');
  assert.equal(bluetoothPrint.getPrinterSettings('printer-a').printBarcode, false);
  assert.equal(bluetoothPrint.getPrinterSettings('printer-b').printBarcode, true);
  assert.ok(storage.has('purebazar.bluetooth.printerSettings.printer-a'));
});

test('label settings ignore legacy inversion values and persist only even dot offsets per device', () => {
  const storage = installLocalStorage();
  storage.set('purebazar.bluetooth.printerSettings.label-printer-legacy', JSON.stringify({
    invertLabel: true,
    labelXOffsetDots: 4,
  }));
  const legacySettings = bluetoothPrint.getPrinterSettings('label-printer-legacy');
  assert.equal(Object.hasOwn(legacySettings, 'invertLabel'), false);
  bluetoothPrint.savePrinterSettings(legacySettings, 'label-printer-legacy');
  assert.equal(
    Object.hasOwn(JSON.parse(storage.get('purebazar.bluetooth.printerSettings.label-printer-legacy')), 'invertLabel'),
    false,
  );

  const defaults = bluetoothPrint.normalizePrinterSettings({});
  assert.equal(defaults.labelXOffsetDots, 0);
  assert.equal(defaults.labelYOffsetDots, 0);

  bluetoothPrint.savePrinterSettings({
    labelXOffsetDots: -41,
    labelYOffsetDots: 41,
  }, 'label-printer-a');
  const saved = bluetoothPrint.getPrinterSettings('label-printer-a');
  assert.equal(Object.hasOwn(saved, 'invertLabel'), false);
  assert.equal(saved.labelXOffsetDots, -40);
  assert.equal(saved.labelYOffsetDots, 40);
  assert.equal(Object.hasOwn(bluetoothPrint.getPrinterSettings('label-printer-b'), 'invertLabel'), false);
  assert.ok(storage.has('purebazar.bluetooth.printerSettings.label-printer-a'));
});

test('Bluetooth label barcode has equal quiet gaps of at least 20 dots for both sizes', () => {
  for (const sizeKey of ['38x25', '32x18']) {
    const layout = getCenteredLabelBarcodeLayout('PB123456', sizeKey);
    assert.equal(layout.leftGap, layout.rightGap);
    assert.ok(layout.leftGap >= 20);
    assert.equal(layout.moduleWidth, 2);
  }
});

test('Bluetooth label renderer fits a two-line name and sends centered label metadata with configured offsets', () => {
  const contexts = [];
  function createCanvas(width, height) {
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < pixels.length; index += 4) {
      pixels.set([255, 255, 255, 255], index);
    }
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
        const color = this.fillStyle === '#fff' ? 255 : 0;
        for (let row = Math.max(0, Math.floor(y)); row < Math.min(height, Math.ceil(y + rectHeight)); row += 1) {
          for (let column = Math.max(0, Math.floor(x)); column < Math.min(width, Math.ceil(x + rectWidth)); column += 1) {
            const offset = (row * width + column) * 4;
            pixels.set([color, color, color, 255], offset);
          }
        }
      },
      fillText(text, x, y) {
        contexts.push({ text, x, y, align: this.textAlign });
      },
      getImageData() {
        return { data: pixels };
      },
    };
    return { width, height, getContext: () => context };
  }

  const result = buildBluetoothLabelBytes([{
    displayName: 'Organic Herbal Hair Oil with Natural Ingredients',
    barcode: 'PB123456',
    price: '12.50',
  }], 'price', '32x18', createCanvas, { labelXOffsetDots: -2, labelYOffsetDots: 4 });
  const commandText = new TextDecoder().decode(result.bytes);
  assert.equal(result.width, 256);
  assert.equal(result.height, 144);
  assert.ok(result.blackPixelCount > 0);
  assert.match(commandText, /BITMAP -2,4,32,144,0,/);
  assert.ok(contexts.filter(({ text }) => text.includes('Organic') || text.includes('Ingredients')).length <= 2);
  assert.ok(contexts.some(({ text }) => text === 'PB123456'));
  assert.ok(contexts.some(({ text }) => text === 'BDT 12.50'));
  const batch = buildBluetoothLabelBytes(Array(5).fill({
    displayName: 'Sample',
    barcode: 'PB123456',
    price: '12.50',
  }), 'price', '38x25', createCanvas);
  assert.equal(batch.jobs.length, 5);
  assert.ok(batch.jobs.every((job) => /SIZE 38 mm,25 mm\r\nGAP 2 mm,0 mm\r\nCLS\r\nBITMAP/.test(new TextDecoder().decode(job))));
  assert.ok(batch.jobs.every((job) => new TextDecoder().decode(job).endsWith('\r\nPRINT 1,1\r\n')));
  const standardSize = buildBluetoothLabelBytes([{
    displayName: 'Sample',
    barcode: 'PB123456',
    price: '12.50',
  }], 'price', '38x25', createCanvas);
  assert.equal(standardSize.bytes.length, 7671);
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
  const printButtonSource = readFileSync(new URL('../src/components/common/bluetooth-print-button.jsx', import.meta.url), 'utf8');
  assert.match(receiptSource, /<BluetoothPrintButton/);
  assert.match(receiptSource, /Left margin \(dots\)/);
  assert.match(receiptSource, /Right margin \(dots\)/);
  assert.match(receiptSource, /Chunk size/);
  assert.match(receiptSource, /Darkness/);
  assert.match(labelSource, /<BluetoothPrintButton/);
  assert.doesNotMatch(labelSource, /Invert label|invertLabel/);
  assert.match(labelSource, /Label X offset \(dots\)/);
  assert.match(labelSource, /Label Y offset \(dots\)/);
  assert.match(labelSource, /Delay between labels \(ms\)/);
  assert.match(labelSource, /min="300"/);
  assert.match(labelSource, /min="-40"\s+max="40"\s+step="2"/);
  assert.match(labelSource, /labelSizeMm:/);
  assert.match(labelSource, /previewCanvas\.toDataURL\('image\/png'\)/);
  assert.match(printButtonSource, /1-bit Bluetooth label bitmap preview/);
  assert.match(printButtonSource, /preview\.debug/);
});
