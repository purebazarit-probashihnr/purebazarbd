import assert from 'node:assert/strict';
import test from 'node:test';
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

test('sending adapts down to 100 then 20-byte chunks and resumes at the failed offset', async () => {
  let connected = true;
  const chunks = [];
  const sent = [];
  let failures = 0;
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
      if (failures < 2) {
        failures += 1;
        connected = false;
        throw new Error('disconnected');
      }
      sent.push(...chunk);
    },
  };
  const bytes = Uint8Array.from({ length: 250 }, (_, index) => index);

  await sendBluetoothBytes(device, characteristic, bytes, { delayMs: 0 });
  assert.equal(chunks[0].length, 180);
  assert.ok(chunks.slice(1).some((chunk) => chunk.length === 100));
  assert.equal(sent.length, 250);
  assert.deepEqual(sent, [...bytes]);
});

test('disconnected status text instructs the user to connect', () => {
  assert.equal(getBluetoothStatusText('disconnected'), 'Not connected. Tap Connect Bluetooth.');
});

test('write uses writeWithoutResponse first and honors an exposed MTU chunk limit', async () => {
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
  assert.equal(writes[0][0], 'without-response');
  assert.equal(writes[0][1], 97);
  assert.ok(writes.every(([method]) => method === 'without-response'));
});
