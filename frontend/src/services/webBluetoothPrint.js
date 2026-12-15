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

function getBluetoothChunkSize(characteristic) {
  const mtu = Number(
    characteristic?.mtu
    ?? characteristic?.negotiatedMtu
    ?? characteristic?.service?.device?.gatt?.mtu
  );
  const mtuChunk = Number.isFinite(mtu) && mtu > 3 ? Math.floor(mtu - 3) : 180;
  return Math.min(180, mtuChunk);
}

async function sendBluetoothBytes(device, characteristic, bytes, options = {}) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  let offset = 0;
  const startedAt = Date.now();
  let chunkSize = getBluetoothChunkSize(characteristic);
  let useWithoutResponse = Boolean(
    characteristic.properties.writeWithoutResponse
    && typeof characteristic.writeValueWithoutResponse === 'function'
  );
  const deviceLabel = device?.name || device?.id || 'printer';
  console.log(`[Bluetooth send] time=${new Date().toISOString()} bytes=${data.length} device=${deviceLabel}`);
  onProgress({ sent: 0, total: data.length, elapsedMs: 0 });

  while (offset < data.length) {
    if (!device.gatt.connected) throw new Error('The Bluetooth printer disconnected.');
    const chunk = data.slice(offset, offset + chunkSize);
    try {
      if (useWithoutResponse) {
        await characteristic.writeValueWithoutResponse(chunk);
      } else if (typeof characteristic.writeValueWithResponse === 'function') {
        await characteristic.writeValueWithResponse(chunk);
      } else {
        await writeChunk(characteristic, chunk);
      }
    } catch (error) {
      if (useWithoutResponse) {
        useWithoutResponse = false;
        chunkSize = 100;
        continue;
      }
      throw error;
    }
    offset += chunk.length;
    onProgress({ sent: offset, total: data.length, elapsedMs: Date.now() - startedAt });
    if (offset < data.length) await wait(options.delayMs === undefined ? 10 : Math.max(0, Number(options.delayMs) || 0));
  }
  console.log(`[Bluetooth send complete] time=${new Date().toISOString()} bytes=${offset} device=${deviceLabel}`);
  return { sent: offset, total: data.length, elapsedMs: Date.now() - startedAt };
}

function encodeBitmap1Bit(rgba, width, height, threshold = 160) {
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

function countBlackPixels(rgba, width, height, threshold = 160) {
  if (!rgba || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('Black-pixel count requires valid RGBA dimensions.');
  }
  let count = 0;
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = pixel * 4;
    if (rgba[offset + 3] === 0) continue;
    const luminance = rgba[offset] * 0.299 + rgba[offset + 1] * 0.587 + rgba[offset + 2] * 0.114;
    if (luminance < threshold) count += 1;
  }
  return count;
}

function countBlackBitmapBytes(bitmap) {
  if (!(bitmap instanceof Uint8Array)) throw new Error('Bitmap bytes must be a Uint8Array.');
  return Array.from(bitmap).filter((byte) => byte !== 0).length;
}

function countBlackBitmapPixels(bitmap, widthDots, heightDots) {
  if (!(bitmap instanceof Uint8Array)) throw new Error('Bitmap bytes must be a Uint8Array.');
  if (!Number.isInteger(widthDots) || !Number.isInteger(heightDots) || widthDots < 1 || heightDots < 1) {
    throw new Error('Bitmap dimensions must be positive whole numbers.');
  }
  const bytesPerRow = Math.ceil(widthDots / 8);
  if (bitmap.length !== bytesPerRow * heightDots) throw new Error('Bitmap byte length does not match its dimensions.');
  let count = 0;
  for (let y = 0; y < heightDots; y += 1) {
    for (let byteX = 0; byteX < bytesPerRow; byteX += 1) {
      const packed = bitmap[y * bytesPerRow + byteX];
      for (let bit = 0; bit < 8; bit += 1) {
        if (byteX * 8 + bit >= widthDots) break;
        if ((packed & (0x80 >> bit)) !== 0) count += 1;
      }
    }
  }
  return count;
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

async function renderDomToBitmap(element, options) {
  if (typeof document === 'undefined' || typeof window === 'undefined') throw new Error('DOM bitmap rendering requires a browser.');
  if (!element) throw new Error('No printable DOM element was found.');
  const widthDots = options.widthDots;
  const heightDots = options.heightDots;
  if (!Number.isInteger(widthDots) || !Number.isInteger(heightDots)) throw new Error('Printer dimensions must be whole dots.');
  const sourceRect = element.getBoundingClientRect();
  const sourceWidth = options.sourceWidthPx || Math.max(1, sourceRect.width);
  const sourceHeight = options.sourceHeightPx || Math.max(1, sourceRect.height);
  const previousTransform = element.style.transform;
  if (options.transform) element.style.setProperty('transform', options.transform);
  let renderedCanvas;
  try {
    const html2canvasModule = await import('html2canvas');
    const html2canvas = html2canvasModule.default;
    renderedCanvas = await html2canvas(element, {
      scale: 1,
      width: sourceWidth,
      height: sourceHeight,
      windowWidth: Math.ceil(sourceWidth),
      windowHeight: Math.ceil(sourceHeight),
      foreignObjectRendering: false,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#fff',
      logging: false,
    });
  } finally {
    if (options.transform) {
      if (previousTransform) element.style.setProperty('transform', previousTransform);
      else element.style.removeProperty('transform');
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = heightDots;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D context is unavailable.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, widthDots, heightDots);
  context.drawImage(renderedCanvas, 0, 0, renderedCanvas.width, renderedCanvas.height, 0, 0, widthDots, heightDots);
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

function findVisibleReceiptElement() {
  if (typeof document === 'undefined') return null;
  const candidates = Array.from(document.querySelectorAll('[data-bluetooth-receipt="true"], .receipt-sheet'));
  return candidates.find((element) => {
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none'
      && style.visibility !== 'hidden'
      && Number(style.opacity) > 0
      && rect.width > 0
      && rect.height > 0
      && rect.left >= 0
      && rect.top >= 0
      && rect.left < window.innerWidth;
  }) || null;
}

async function waitForReceiptCaptureAssets(element) {
  if (document?.fonts?.ready) await document.fonts.ready;
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(images.map(async (image) => {
    if (image.complete && image.naturalWidth > 0) return;
    await new Promise((resolve) => {
      image.addEventListener('load', resolve, { once: true });
      image.addEventListener('error', resolve, { once: true });
    });
    if (typeof image.decode === 'function') {
      try { await image.decode(); } catch {}
    }
  }));
  const barcodeSvgs = Array.from(element.querySelectorAll('svg, [class*="barcode"] canvas'));
  if (barcodeSvgs.length > 0) {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

function buildEscPosReceiptBands(widthDots, heightDots, bitmap) {
  if (!Number.isInteger(widthDots) || !Number.isInteger(heightDots) || widthDots < 1 || heightDots < 1) {
    throw new Error('ESC/POS bitmap dimensions must be positive whole numbers.');
  }
  const bytesPerRow = Math.ceil(widthDots / 8);
  if (bitmap.length !== bytesPerRow * heightDots) {
    throw new Error('ESC/POS bitmap byte length does not match its dimensions.');
  }
  const parts = [Uint8Array.of(0x1b, 0x40)];
  for (let bandY = 0; bandY < heightDots; bandY += 128) {
    const bandHeight = Math.min(128, heightDots - bandY);
    parts.push(Uint8Array.of(
      0x1d, 0x76, 0x30, 0x00,
      bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
      bandHeight & 0xff, (bandHeight >> 8) & 0xff,
    ));
    const start = bandY * bytesPerRow;
    parts.push(bitmap.slice(start, start + bandHeight * bytesPerRow));
  }
  parts.push(Uint8Array.of(0x1b, 0x64, 0x04));
  parts.push(Uint8Array.of(0x1d, 0x56, 0x42, 0x00));
  return concatBytes(parts);
}

async function buildReceiptEscPosBitmap(element, paperWidth = '80mm') {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('Bluetooth receipt rendering requires a browser.');
  }
  const widths = { '58mm': 384, '80mm': 576 };
  const widthDots = widths[paperWidth] || 576;
  let captureElement = findVisibleReceiptElement();
  if (!captureElement && element) {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    if (rect.width > 0 && rect.height > 0 && style.display !== 'none'
      && style.visibility !== 'hidden' && Number(style.opacity) > 0) {
      captureElement = element;
    }
  }
  let clone = null;
  if (!captureElement) {
    const source = element?.cloneNode(true) || document.querySelector('.receipt-sheet')?.cloneNode(true);
    if (!source) throw new Error('The printable receipt DOM is not available.');
    clone = source;
    clone.style.cssText = [
      'display:block',
      'visibility:visible',
      'opacity:1',
      'position:fixed',
      'left:0',
      'top:0',
      `width:${widthDots}px`,
      'max-width:none',
      'height:auto',
      'z-index:1',
      'pointer-events:none',
      'background:#ffffff',
    ].join(';');
    document.body.appendChild(clone);
    captureElement = clone;
  }
  try {
    await waitForReceiptCaptureAssets(captureElement);
    const rect = captureElement.getBoundingClientRect();
    const elementWidth = rect.width;
    const elementHeight = rect.height;
    if (elementWidth <= 0 || elementHeight <= 0) {
      throw new Error('Receipt element has zero size.');
    }
    const html2canvasModule = await import('html2canvas');
    const html2canvas = html2canvasModule.default;
    const scale = widthDots / elementWidth;
    const renderedCanvas = await html2canvas(captureElement, {
      scale,
      width: elementWidth,
      height: elementHeight,
      windowWidth: Math.ceil(elementWidth),
      windowHeight: Math.ceil(elementHeight),
      backgroundColor: '#ffffff',
      foreignObjectRendering: false,
      useCORS: true,
      allowTaint: false,
      logging: false,
    });
    const heightDots = Math.max(1, Math.ceil(elementHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = widthDots;
    canvas.height = heightDots;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, widthDots, heightDots);
    context.drawImage(renderedCanvas, 0, 0, widthDots, heightDots);
    const rgba = context.getImageData(0, 0, widthDots, heightDots).data;
    const blackPixelCountBeforeThreshold = countBlackPixels(rgba, widthDots, heightDots, 160);
    const bitmap = encodeBitmap1Bit(rgba, widthDots, heightDots, 160);
    const blackPixelCount = countBlackBitmapPixels(bitmap, widthDots, heightDots);
    const fullyWhite = blackPixelCountBeforeThreshold === 0 || blackPixelCount === 0;
    const previewUrl = canvas.toDataURL('image/png');
    return {
      bytes: buildEscPosReceiptBands(widthDots, heightDots, bitmap),
      previewUrl,
      widthDots,
      heightDots,
      elementWidth,
      elementHeight,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      blackPixelCountBeforeThreshold,
      blackPixelCount,
      fullyWhite,
      debug: fullyWhite ? 'Debug: canvas is fully white or receipt element produced no dark pixels.' : '',
      blackByteCount: countBlackBitmapBytes(bitmap),
    };
  } finally {
    if (clone?.parentNode) clone.parentNode.removeChild(clone);
  }
}

function buildBluetoothTestPrintBytes() {
  const encoder = new TextEncoder();
  const header = Uint8Array.of(0x1b, 0x40);
  const text = concatBytes([encoder.encode('TEST 123'), Uint8Array.of(0x0a, 0x0a, 0x0a)]);
  const widthBytes = 576 / 8;
  const heightBytes = 40;
  const rasterHeader = Uint8Array.of(
    0x1d, 0x76, 0x30, 0x00,
    widthBytes & 0xff, (widthBytes >> 8) & 0xff,
    heightBytes & 0xff, (heightBytes >> 8) & 0xff,
  );
  const bar = new Uint8Array(widthBytes * heightBytes);
  bar.fill(0xff);
  const feeds = Uint8Array.of(0x0a, 0x0a, 0x0a, 0x0a);
  return {
    bytes: concatBytes([header, text, rasterHeader, bar, feeds]),
    parts: [
      { name: 'ESC @ + TEST 123 + 3 line feeds', bytes: concatBytes([header, text]) },
      { name: 'GS v 0 576 x 40 fully black bar', bytes: concatBytes([rasterHeader, bar]) },
      { name: '4 line feeds', bytes: feeds },
    ],
  };
}

module.exports = {
  OPTIONAL_SERVICES,
  buildLabelTsplBitmap,
  buildReceiptEscPosBitmap,
  buildReceiptTsplBitmap,
  buildEscPosReceiptBands,
  buildBluetoothTestPrintBytes,
  buildTsplBitmap,
  countBlackBitmapBytes,
  countBlackBitmapPixels,
  countBlackPixels,
  createBluetoothConnectionManager,
  discoverWritableCharacteristic,
  encodeBitmap1Bit,
  findVisibleReceiptElement,
  getBluetoothChunkSize,
  getBluetoothStatusText,
  getLastPrinterId,
  rememberPrinter,
  sendBluetoothBytes,
};
