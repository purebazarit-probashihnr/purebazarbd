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
const PAPER_MODE_PREFIX = 'purebazar.bluetooth.paperMode.';

function getPaperMode(deviceId) {
  const mode = deviceId && globalThis.localStorage.getItem(`${PAPER_MODE_PREFIX}${deviceId}`);
  return mode === 'label' || mode === 'receipt' ? mode : null;
}

function setPaperMode(deviceId, mode) {
  if (!deviceId || !['label', 'receipt'].includes(mode)) return;
  globalThis.localStorage.setItem(`${PAPER_MODE_PREFIX}${deviceId}`, mode);
}

function rememberPrinter(deviceId, characteristicUuid) {
  globalThis.localStorage.setItem(DEVICE_ID_KEY, deviceId);
  globalThis.localStorage.setItem(CHARACTERISTIC_UUID_KEY, characteristicUuid);
}

function getLastPrinterId() {
  return globalThis.localStorage.getItem(DEVICE_ID_KEY);
}

function supportsWrite(characteristic) {
  return characteristic.properties.write || characteristic.properties.writeWithoutResponse;
}

async function discoverWritableCharacteristic(device) {
  const server = await device.gatt.connect();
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

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function reconnect(device) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (device.gatt.connected) return;
    try {
      await device.gatt.connect();
      return;
    } catch (error) {
      lastError = error;
      if (attempt < 4) await wait(300 * (attempt + 1));
    }
  }
  throw lastError || new Error('Unable to reconnect to the Bluetooth printer.');
}

async function writeChunk(characteristic, chunk) {
  const properties = characteristic.properties;
  if (properties.write && typeof characteristic.writeValueWithResponse === 'function') {
    await characteristic.writeValueWithResponse(chunk);
  } else if (properties.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === 'function') {
    await characteristic.writeValueWithoutResponse(chunk);
  } else if ((properties.write || properties.writeWithoutResponse) && typeof characteristic.writeValue === 'function') {
    await characteristic.writeValue(chunk);
  } else {
    throw new Error('The Bluetooth printer does not expose a supported write method.');
  }
}

async function writeAfterReconnect(device, characteristic, chunk) {
  if (!device.gatt.connected) await reconnect(device);
  try {
    await writeChunk(characteristic, chunk);
  } catch (error) {
    if (device.gatt.connected) throw error;
    await reconnect(device);
    await writeChunk(characteristic, chunk);
  }
}

async function sendBluetoothBytes(device, characteristic, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let offset = 0;
  let chunkSize = 100;

  while (offset < data.length) {
    let chunk = data.slice(offset, offset + chunkSize);
    try {
      await writeChunk(characteristic, chunk);
    } catch (error) {
      if (chunkSize === 100) {
        chunkSize = 20;
        chunk = data.slice(offset, offset + chunkSize);
        await writeAfterReconnect(device, characteristic, chunk);
      } else {
        if (device.gatt.connected) throw error;
        await reconnect(device);
        await writeChunk(characteristic, chunk);
      }
    }
    offset += chunk.length;
    if (offset < data.length) await wait(30);
  }
}

module.exports = {
  OPTIONAL_SERVICES,
  discoverWritableCharacteristic,
  getLastPrinterId,
  getPaperMode,
  rememberPrinter,
  sendBluetoothBytes,
  setPaperMode,
};
