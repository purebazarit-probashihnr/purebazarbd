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

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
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

async function sendBluetoothBytes(device, characteristic, bytes, options = {}) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  let offset = 0;
  const startedAt = Date.now();
  const deviceLabel = device?.name || device?.id || 'printer';
  console.log(`[Bluetooth send] time=${new Date().toISOString()} bytes=${data.length} device=${deviceLabel}`);
  onProgress({ sent: 0, total: data.length, elapsedMs: 0 });

  while (offset < data.length) {
    if (!device.gatt.connected) throw new Error('The Bluetooth printer disconnected.');
    const chunk = data.slice(offset, offset + 100);
    await writeChunk(characteristic, chunk);
    offset += chunk.length;
    onProgress({ sent: offset, total: data.length, elapsedMs: Date.now() - startedAt });
    if (offset < data.length) await wait(options.delayMs === undefined ? 2 : Math.min(10, Math.max(0, Number(options.delayMs) || 0)));
  }
  console.log(`[Bluetooth send complete] time=${new Date().toISOString()} bytes=${offset} device=${deviceLabel}`);
  return { sent: offset, total: data.length, elapsedMs: Date.now() - startedAt };
}

function encodeBitmap1Bit(rgba, width, height, threshold = 155) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('Bitmap dimensions must be positive whole numbers.');
  }
  if (!rgba || rgba.length < width * height * 4) throw new Error('Bitmap pixel data is incomplete.');
  const bytesPerRow = Math.ceil(width / 8);
  const output = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y += 1) {
    for (let byteX = 0; byteX < bytesPerRow; byteX += 1) {
      let packed = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        const x = byteX * 8 + bit;
        if (x >= width) continue;
        const pixel = (y * width + x) * 4;
        if (rgba[pixel + 3] === 0) continue;
        const luminance = rgba[pixel] * 0.299 + rgba[pixel + 1] * 0.587 + rgba[pixel + 2] * 0.114;
        if (luminance < threshold) packed |= 0x80 >> bit;
      }
      output[y * bytesPerRow + byteX] = packed;
    }
  }
  return output;
}

function concatBytes(parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  parts.forEach((part) => {
    output.set(part instanceof Uint8Array ? part : Uint8Array.from(part), offset);
    offset += part.length;
  });
  return output;
}

function buildTsplBitmap(widthDots, heightDots, bitmap) {
  if (!Number.isInteger(widthDots) || !Number.isInteger(heightDots) || widthDots < 1 || heightDots < 1) {
    throw new Error('TSPL bitmap dimensions must be positive whole numbers.');
  }
  const bytesPerRow = Math.ceil(widthDots / 8);
  if (bitmap.length !== bytesPerRow * heightDots) throw new Error('TSPL bitmap byte length does not match its dimensions.');
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`CLS\r\nBITMAP 0,0,${bytesPerRow},${heightDots},0,`);
  return concatBytes([prefix, bitmap]);
}

function inlineComputedStyles(source, clone) {
  if (!source || !clone) return;
  const sourceNodes = [source, ...source.querySelectorAll('*')];
  const cloneNodes = [clone, ...clone.querySelectorAll('*')];
  sourceNodes.forEach((node, index) => {
    const target = cloneNodes[index];
    if (!target || typeof window === 'undefined') return;
    const style = window.getComputedStyle(node);
    const css = [];
    for (const property of ['display','position','box-sizing','width','height','min-height','max-width','margin','padding','border','border-collapse','color','background','background-color','font','font-family','font-size','font-weight','line-height','text-align','text-decoration','vertical-align','white-space','overflow','transform','object-fit','image-rendering','flex','flex-direction','align-items','justify-content','gap','grid','grid-template','word-break','overflow-wrap','letter-spacing']) {
      const value = style.getPropertyValue(property);
      if (value) css.push(`${property}:${value}`);
    }
    if (css.length) target.setAttribute('style', css.join(';'));
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Failed to encode print asset "${blob.type || 'unknown type'}" as a data URL.`));
    reader.readAsDataURL(blob);
  });
}

async function loadPrintAssetAsDataUrl(assetUrl) {
  if (!assetUrl || assetUrl.startsWith('data:')) return assetUrl;
  let absoluteUrl = assetUrl;
  try {
    absoluteUrl = new URL(assetUrl, document.baseURI).href;
  } catch {
    throw new Error(`Failed to load print asset "${assetUrl}": invalid URL.`);
  }
  let response;
  try {
    response = await fetch(absoluteUrl, { mode: 'cors', credentials: 'same-origin' });
  } catch (error) {
    throw new Error(`Failed to load print asset "${absoluteUrl}": ${error.message || 'network or CORS request failed'}`);
  }
  if (!response.ok) throw new Error(`Failed to load print asset "${absoluteUrl}": HTTP ${response.status}`);
  return blobToDataUrl(await response.blob());
}

async function inlinePrintAssets(clone) {
  const urlAttributes = ['src', 'href', 'poster'];
  const elements = [clone, ...clone.querySelectorAll('*')];
  for (const element of elements) {
    for (const attribute of urlAttributes) {
      if (!element.hasAttribute(attribute)) continue;
      const value = element.getAttribute(attribute);
      if (!value || value.startsWith('#') || value.startsWith('data:')) continue;
      const dataUrl = await loadPrintAssetAsDataUrl(value);
      element.setAttribute(attribute, dataUrl);
    }

    if (element.hasAttribute('style')) {
      const style = element.getAttribute('style');
      const urls = [...style.matchAll(/url\((['"]?)([^)'"]+)\1\)/gi)];
      let nextStyle = style;
      for (const match of urls) {
        const value = match[2];
        if (value.startsWith('data:')) continue;
        const dataUrl = await loadPrintAssetAsDataUrl(value);
        nextStyle = nextStyle.replace(match[0], `url("${dataUrl}")`);
      }
      element.setAttribute('style', nextStyle);
    }
  }
}

async function renderDomToBitmap(element, options) {
  if (typeof document === 'undefined' || typeof window === 'undefined') throw new Error('DOM bitmap rendering requires a browser.');
  if (!element) throw new Error('No printable DOM element was found.');
  const widthDots = options.widthDots;
  const heightDots = options.heightDots;
  if (!Number.isInteger(widthDots) || !Number.isInteger(heightDots)) throw new Error('Printer dimensions must be whole dots.');
  const sourceRect = element.getBoundingClientRect();
  const scaleX = widthDots / Math.max(1, sourceRect.width);
  const scaleY = options.useMeasuredHeight ? 1 : heightDots / Math.max(1, sourceRect.height);
  const clone = element.cloneNode(true);
  inlineComputedStyles(element, clone);
  const sourceWidth = options.sourceWidthPx || Math.max(1, sourceRect.width);
  const sourceHeight = options.sourceHeightPx || Math.max(1, sourceRect.height);
  clone.style.setProperty('width', `${sourceWidth}px`);
  if (options.sourceHeightPx) clone.style.setProperty('height', `${sourceHeight}px`);
  clone.style.setProperty('transform', options.transform || 'none');
  await inlinePrintAssets(clone);
  const serialized = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sourceWidth}" height="${sourceHeight}" viewBox="0 0 ${sourceWidth} ${sourceHeight}"><foreignObject width="100%" height="100%">${serialized}</foreignObject></svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('Unable to render the print layout from the data URL. Check print assets and fonts.'));
    image.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = heightDots;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D context is unavailable.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, widthDots, heightDots);
  context.drawImage(image, 0, 0, sourceWidth, sourceHeight, 0, 0, widthDots, heightDots);
  const rgba = context.getImageData(0, 0, widthDots, heightDots).data;
  return { canvas, bitmap: encodeBitmap1Bit(rgba, widthDots, heightDots) };
}

async function buildLabelTsplBitmap(element, sizeKey, copies, horizontalOffsetMm = 0) {
  const sizes = {
    '38x25': { widthDots: 304, heightDots: 200, widthMm: 38, heightMm: 25 },
    '32x18': { widthDots: 256, heightDots: 144, widthMm: 32, heightMm: 18 },
  };
  const size = sizes[sizeKey];
  if (!size) throw new Error('Mobile label printing supports only 38x25 and 32x18.');
  const copyCount = Number(copies);
  if (!Number.isInteger(copyCount) || copyCount < 1 || copyCount > 500) throw new Error('Label copies must be a whole number from 1 to 500.');
  const rect = element?.getBoundingClientRect();
  const offsetPx = Number.isFinite(Number(horizontalOffsetMm))
    ? Math.min(20, Math.max(-20, Number(horizontalOffsetMm))) * 96 / 25.4
    : 0;
  const rendered = await renderDomToBitmap(element, {
    widthDots: size.widthDots,
    heightDots: size.heightDots,
    sourceWidthPx: rect?.width || (size.widthMm * 96 / 25.4),
    sourceHeightPx: size.heightMm * 96 / 25.4,
    transform: offsetPx ? `translateX(${offsetPx}px)` : 'none',
  });
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`SIZE ${size.widthMm} mm,${size.heightMm} mm\r\nGAP 2 mm,0 mm\r\nCLS\r\n`);
  const bitmapCommand = encoder.encode(`BITMAP 0,0,${Math.ceil(size.widthDots / 8)},${size.heightDots},0,`);
  return concatBytes([prefix, bitmapCommand, rendered.bitmap, encoder.encode(`\r\nPRINT 1,${copyCount}`)]);
}

async function buildReceiptTsplBitmap(element, paperWidth) {
  const widths = { '58mm': 384, '80mm': 576 };
  const widthDots = widths[paperWidth];
  if (!widthDots) throw new Error('Receipt width must be 58mm or 80mm.');
  const rect = element.getBoundingClientRect();
  const heightDots = Math.max(1, Math.ceil(rect.height * 203 / 96));
  const heightMm = Math.max(1, Math.ceil(heightDots / 8));
  const rendered = await renderDomToBitmap(element, {
    widthDots,
    heightDots,
    sourceWidthPx: rect.width || (widthDots * 96 / 203),
    sourceHeightPx: rect.height,
    useMeasuredHeight: true,
  });
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`SIZE ${paperWidth},${heightMm} mm\r\nGAP 0 mm,0 mm\r\nCLS\r\n`);
  const bitmapCommand = encoder.encode(`BITMAP 0,0,${Math.ceil(widthDots / 8)},${heightDots},0,`);
  return concatBytes([prefix, bitmapCommand, rendered.bitmap, encoder.encode('\r\nPRINT 1,1')]);
}

module.exports = {
  OPTIONAL_SERVICES,
  buildLabelTsplBitmap,
  buildReceiptTsplBitmap,
  buildTsplBitmap,
  createBluetoothConnectionManager,
  discoverWritableCharacteristic,
  encodeBitmap1Bit,
  getBluetoothStatusText,
  getLastPrinterId,
  rememberPrinter,
  sendBluetoothBytes,
};
