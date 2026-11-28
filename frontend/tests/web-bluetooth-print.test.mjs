import assert from 'node:assert/strict';
import test from 'node:test';
import bluetoothPrint from '../src/services/webBluetoothPrint.js';

const {
  discoverWritableCharacteristic,
  getPaperMode,
  OPTIONAL_SERVICES,
  rememberPrinter,
  sendBluetoothBytes,
  setPaperMode,
} = bluetoothPrint;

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

test('paper mode and printer details are stored per selected device', () => {
  const entries = new Map();
  globalThis.localStorage = {
    getItem: (key) => entries.get(key) || null,
    setItem: (key, value) => entries.set(key, value),
  };

  setPaperMode('printer-one', 'label');
  setPaperMode('printer-two', 'receipt');
  rememberPrinter('printer-two', 'characteristic-two');

  assert.equal(getPaperMode('printer-one'), 'label');
  assert.equal(getPaperMode('printer-two'), 'receipt');
  assert.equal(entries.get('purebazar.bluetooth.deviceId'), 'printer-two');
  assert.equal(entries.get('purebazar.bluetooth.characteristicUuid'), 'characteristic-two');
  delete globalThis.localStorage;
});

test('sending falls back to 20-byte chunks and resumes at the failed offset after reconnect', async () => {
  let connected = true;
  const chunks = [];
  let first = true;
  const device = {
    gatt: {
      get connected() { return connected; },
      connect: async () => { connected = true; return {}; },
    },
  };
  const characteristic = {
    properties: { write: true },
    async writeValueWithResponse(chunk) {
      chunks.push([...chunk]);
      if (first) {
        first = false;
        connected = false;
        throw new Error('disconnected');
      }
    },
  };
  const bytes = Uint8Array.from({ length: 45 }, (_, index) => index);

  await sendBluetoothBytes(device, characteristic, bytes);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [45, 20, 20, 5]);
  assert.deepEqual(chunks.slice(1).flat(), [...bytes]);
});
