const OPTIONAL_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
];
const DEVICE_ID_KEY = 'purebazar.bluetooth.deviceId';
const CHARACTERISTIC_UUID_KEY = 'purebazar.bluetooth.characteristicUuid';

function rememberPrinter(deviceId, characteristicUuid) {
  globalThis.localStorage.setItem(DEVICE_ID_KEY, deviceId);
  globalThis.localStorage.setItem(CHARACTERISTIC_UUID_KEY, characteristicUuid);
}

function getLastPrinterId() {
  return globalThis.localStorage.getItem(DEVICE_ID_KEY);
}

function getBluetoothStatusText(status, deviceName) {
  if (status === 'connected') return `Bluetooth printer connected: ${deviceName}`;
  if (status === 'connecting') return 'Connecting...';
  if (status === 'lost') return 'Connection lost. Tap Connect Bluetooth to reconnect.';
  return 'Not connected. Tap Connect Bluetooth.';
}

function supportsWrite(characteristic) {
  return characteristic.properties.write || characteristic.properties.writeWithoutResponse;
}

async function discoverWritableCharacteristic(device) {
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const services = await server.getPrimaryServices();
  const report = [];
  let writableCharacteristic = null;

  for (const service of services) {
    const characteristics = await service.getCharacteristics();
    const serviceReport = { uuid: service.uuid, characteristics: [] };
    for (const characteristic of characteristics) {
      serviceReport.characteristics.push({
        uuid: characteristic.uuid,
        write: Boolean(characteristic.properties.write),
        writeWithoutResponse: Boolean(characteristic.properties.writeWithoutResponse),
      });
      if (!writableCharacteristic && supportsWrite(characteristic)) {
        writableCharacteristic = characteristic;
      }
    }
    report.push(serviceReport);
  }

  return {
    characteristic: writableCharacteristic,
    report: JSON.stringify({ device: device.name || device.id, services: report }, null, 2),
  };
}

function createBluetoothConnectionManager(onStatusChange = () => {}) {
  let status = 'disconnected';
  let device = null;
  let characteristic = null;
  let hasConnected = false;
  let disconnectListener = null;

  function setStatus(nextStatus) {
    status = nextStatus;
    onStatusChange(status);
  }

  function watchDevice(nextDevice) {
    if (device && disconnectListener) {
      device.removeEventListener('gattserverdisconnected', disconnectListener);
    }
    device = nextDevice;
    disconnectListener = () => {
      if (device !== nextDevice || nextDevice.gatt.connected) return;
      characteristic = null;
      hasConnected = true;
      setStatus('lost');
    };
    device.addEventListener('gattserverdisconnected', disconnectListener);
  }

  async function establishConnection(nextDevice, reconnecting) {
    setStatus('connecting');
    watchDevice(nextDevice);
    try {
      const result = await discoverWritableCharacteristic(nextDevice);
      if (!result.characteristic) throw new Error('The Bluetooth printer does not expose a writable port.');
      if (!nextDevice.gatt.connected) throw new Error('The Bluetooth printer disconnected before connecting.');
      characteristic = result.characteristic;
      rememberPrinter(nextDevice.id, characteristic.uuid);
      hasConnected = true;
      setStatus('connected');
      return { device: nextDevice, characteristic };
    } catch (error) {
      characteristic = null;
      setStatus(reconnecting ? 'lost' : 'disconnected');
      throw error;
    }
  }

  function isConnected() {
    if (device && characteristic && device.gatt.connected) return true;
    if (status === 'connected') setStatus(hasConnected ? 'lost' : 'disconnected');
    return false;
  }

  return {
    connect: (nextDevice) => establishConnection(nextDevice, false),
    reconnect: (nextDevice) => establishConnection(nextDevice, true),
    getStatus: () => status,
    getConnection: () => (isConnected() ? { device, characteristic } : null),
    isConnected,
    dispose() {
      if (device && disconnectListener) {
        device.removeEventListener('gattserverdisconnected', disconnectListener);
      }
    },
  };
}

async function writeChunk(characteristic, chunk) {
  const properties = characteristic.properties;
  if (properties.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === 'function') {
    await characteristic.writeValueWithoutResponse(chunk);
  } else if (properties.write && typeof characteristic.writeValueWithResponse === 'function') {
    await characteristic.writeValueWithResponse(chunk);
  } else if ((properties.write || properties.writeWithoutResponse) && typeof characteristic.writeValue === 'function') {
    await characteristic.writeValue(chunk);
  } else {
    throw new Error('The Bluetooth printer does not expose a supported write method.');
  }
}

function getStartingChunkSize(device, characteristic) {
  const candidates = [
    characteristic?.mtu,
    characteristic?.maxPacketSize,
    device?.mtu,
    device?.gatt?._mtu,
  ];
  const mtu = candidates.find((value) => Number.isInteger(value) && value > 3);
  return mtu ? Math.min(100, mtu - 3) : 100;
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function sendBluetoothBytes(device, characteristic, bytes, options = {}) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  let offset = 0;
  let chunkSize = getStartingChunkSize(device, characteristic);
  const startedAt = Date.now();
  const deviceLabel = device?.name || device?.id || 'printer';
  console.log(`[Bluetooth send] time=${new Date().toISOString()} bytes=${data.length} device=${deviceLabel}`);
  onProgress({ sent: 0, total: data.length, elapsedMs: 0 });

  while (offset < data.length) {
    const remaining = data.length - offset;
    const chunk = data.slice(offset, offset + Math.min(chunkSize, remaining));
    try {
      await writeChunk(characteristic, chunk);
    } catch (error) {
      console.error(`[Bluetooth send failed] time=${new Date().toISOString()} bytes=${data.length} sent=${offset} device=${deviceLabel}`, error);
      throw error;
    }
    offset += chunk.length;
    onProgress({ sent: offset, total: data.length, elapsedMs: Date.now() - startedAt });
    if (offset < data.length) await delay(options.delayMs === undefined ? 20 : options.delayMs);
  }
  console.log(`[Bluetooth send complete] time=${new Date().toISOString()} bytes=${offset} device=${deviceLabel}`);
  return { sent: offset, total: data.length, elapsedMs: Date.now() - startedAt };
}

module.exports = {
  OPTIONAL_SERVICES,
  createBluetoothConnectionManager,
  discoverWritableCharacteristic,
  getBluetoothStatusText,
  getLastPrinterId,
  rememberPrinter,
  sendBluetoothBytes,
};
