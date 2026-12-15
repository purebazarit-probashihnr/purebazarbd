import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import bluetoothPrint from '../src/services/webBluetoothPrint.js';

const {
  createBluetoothConnectionManager,
  discoverWritableCharacteristic,
  getBluetoothStatusText,
  getLastPrinterId,
  OPTIONAL_SERVICES,
  sendBluetoothBytes,
} = bluetoothPrint;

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

test('sending uses 100-byte chunks with a 20 ms default delay', async () => {
  const chunks = [];
  const sent = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      chunks.push([...chunk]);
      sent.push(...chunk);
    },
  };
  const bytes = Uint8Array.from({ length: 250 }, (_, index) => index);

  await sendBluetoothBytes(device, characteristic, bytes, { delayMs: 0 });
  assert.deepEqual(chunks.map((chunk) => chunk.length), [100, 100, 50]);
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
  await assert.rejects(sendBluetoothBytes(device, characteristic, Uint8Array.from({ length: 250 }), { delayMs: 0 }), /printer write failed/);
  assert.deepEqual(writes, [100]);
});

test('disconnected status text instructs the user to connect', () => {
  assert.equal(getBluetoothStatusText('disconnected'), 'Not connected. Tap Connect Bluetooth.');
});

test('write with response uses 100-byte chunks', async () => {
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
    },
  };
  await sendBluetoothBytes(device, characteristic, Uint8Array.from({ length: 190 }, (_, index) => index), { delayMs: 0 });
  assert.deepEqual(writes.map(([method, length]) => [method, length]), [
    ['with-response', 100],
    ['with-response', 90],
  ]);
});

test('chunker sends every byte in order in chunks of at most 100 bytes', async () => {
  const writes = [];
  const device = { gatt: { connected: true } };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      writes.push([...chunk]);
    },
  };
  const bytes = Uint8Array.from({ length: 237 }, (_, index) => (index * 7) & 0xff);

  await sendBluetoothBytes(device, characteristic, bytes, { delayMs: 0 });

  assert.deepEqual(writes.flat(), [...bytes]);
  assert.ok(writes.every((chunk) => chunk.length <= 100));
  assert.deepEqual(writes.map((chunk) => chunk.length), [100, 100, 37]);
});

test('print button shows an explicit connect action and requests Bluetooth directly from the tap', () => {
  const source = readFileSync(new URL('../src/components/common/bluetooth-print-button.jsx', import.meta.url), 'utf8');
  assert.match(source, />\s*\{busy \? 'Connecting...' : 'Connect Bluetooth'\}\s*<\/button>/);
  assert.match(source, /const deviceRequest = navigator\.bluetooth\.requestDevice\(\{/);
  assert.ok(source.indexOf('const deviceRequest = navigator.bluetooth.requestDevice') < source.indexOf('const device = await deviceRequest'));
  assert.match(source, /isPhone && available && !connected/);
  assert.match(source, /if \(typeof onUsbPrint === 'function'\) onUsbPrint\(\)/);
  assert.match(source, /document\.fonts\.ready/);
  assert.doesNotMatch(source, /Exact 1-bit bitmap preview|bitmapPreviews|ExactBitmapPreview/);
  assert.doesNotMatch(source, /Try again|retryBluetooth/);
});

test('mobile bitmap rendering uses html2canvas without foreignObject or tainted canvases', () => {
  const source = readFileSync(new URL('../src/services/webBluetoothPrint.js', import.meta.url), 'utf8');
  assert.match(source, /options\.delayMs === undefined \? 20/);
  assert.match(source, /writeValueWithResponse\(chunk\)/);
  assert.match(source, /html2canvas\(element/);
  assert.match(source, /foreignObjectRendering:\s*false/);
  assert.match(source, /useCORS:\s*true/);
  assert.match(source, /allowTaint:\s*false/);
  assert.doesNotMatch(source, /<foreignObject\b|\bforeignObject\b|data:image\/svg\+xml|URL\.createObjectURL|new Blob\(\[svg\]/);
});

test('receipt and label screens use the shared visible Bluetooth connection control', () => {
  const receiptSource = readFileSync(new URL('../src/components/pos/invoice-modal.jsx', import.meta.url), 'utf8');
  const labelSource = readFileSync(new URL('../src/app/inventory/barcodes/page.jsx', import.meta.url), 'utf8');
  assert.match(receiptSource, /<BluetoothPrintButton/);
  assert.match(labelSource, /<BluetoothPrintButton/);
});
