const { buildBluetoothReceiptLayout } = require('./bluetooth-receipt-layout.cjs');
const {
  buildBluetoothLabelBytes,
  createLabelPreviewRgba,
  getCenteredLabelBarcodeLayout,
  packLabelBitmap,
} = require('./bluetooth-label-raster.cjs');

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
const BLUETOOTH_SPEED_PRESETS = [
  { chunkSize: 100, delayMs: 10, label: '100/10' },
  { chunkSize: 180, delayMs: 10, label: '180/10' },
  { chunkSize: 240, delayMs: 0, label: '240/0' },
  { chunkSize: 240, delayMs: 5, label: '240/5' },
];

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

const PRINTER_SETTINGS_KEY_PREFIX = 'purebazar.bluetooth.printerSettings.';

function clampMargin(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(96, Math.max(0, Math.round(number)));
}

function clampLabelOffset(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  const bounded = Math.min(40, Math.max(-40, number));
  return Math.sign(bounded) * Math.round(Math.abs(bounded) / 2) * 2;
}

function normalizePrinterSettings(value = {}) {
  const chunkSize = [100, 180, 240].includes(Number(value.chunkSize)) ? Number(value.chunkSize) : 240;
  const delayMs = [0, 5, 10, 20].includes(Number(value.delayMs)) ? Number(value.delayMs) : 0;
  const configuredLabelDelay = Number(value.labelDelayMs);
  const labelDelayMs = Number.isFinite(configuredLabelDelay)
    ? Math.max(300, Math.round(configuredLabelDelay))
    : 700;
  const darkness = value.darkness === 'Normal' ? 'Normal' : 'Darker';
  return {
    leftMargin: clampMargin(value.leftMargin),
    rightMargin: clampMargin(value.rightMargin),
    chunkSize,
    delayMs,
    labelDelayMs,
    darkness,
    printBarcode: value.printBarcode !== false,
    labelXOffsetDots: clampLabelOffset(value.labelXOffsetDots),
    labelYOffsetDots: clampLabelOffset(value.labelYOffsetDots),
  };
}

function getPrinterSettings(deviceId) {
  const id = deviceId || getLastPrinterId() || 'default';
  try {
    const saved = globalThis.localStorage?.getItem(`${PRINTER_SETTINGS_KEY_PREFIX}${id}`);
    return normalizePrinterSettings(saved ? JSON.parse(saved) : {});
  } catch {
    return normalizePrinterSettings();
  }
}

function savePrinterSettings(settings, deviceId) {
  const id = deviceId || getLastPrinterId() || 'default';
  const normalized = normalizePrinterSettings(settings);
  globalThis.localStorage?.setItem(`${PRINTER_SETTINGS_KEY_PREFIX}${id}`, JSON.stringify(normalized));
  return normalized;
}

function calculateReceiptCanvasLayout(paperWidth = '80mm', leftMargin = 0, rightMargin = 0) {
  const canvasWidth = paperWidth === '58mm' ? 384 : 576;
  const left = clampMargin(leftMargin);
  const right = clampMargin(rightMargin);
  const contentWidth = Math.max(1, canvasWidth - left - right);
  return { canvasWidth, left, right, contentWidth };
}

function shouldUseReceiptFallback(measuredHeight, blackPixelCount) {
  return Number(measuredHeight) < 120 || Number(blackPixelCount) === 0;
}

function getDarknessThreshold(darkness = 'Normal') {
  return darkness === 'Darker' ? 190 : 140;
}

function cropFullyWhiteRows(bitmap, widthDots, heightDots, keepBlankRows = 16) {
  if (!(bitmap instanceof Uint8Array)) throw new Error('Bitmap bytes must be a Uint8Array.');
  if (!Number.isInteger(widthDots) || !Number.isInteger(heightDots) || widthDots < 1 || heightDots < 1) {
    throw new Error('Bitmap dimensions must be positive whole numbers.');
  }
  const bytesPerRow = Math.ceil(widthDots / 8);
  if (bitmap.length !== bytesPerRow * heightDots) throw new Error('Bitmap byte length does not match its dimensions.');
  let firstInkRow = -1;
  let lastInkRow = -1;
  for (let y = 0; y < heightDots; y += 1) {
    for (let x = 0; x < bytesPerRow; x += 1) {
      if (bitmap[y * bytesPerRow + x] !== 0) {
        if (firstInkRow < 0) firstInkRow = y;
        lastInkRow = y;
        break;
      }
    }
  }
  if (firstInkRow < 0) {
    const blankHeight = Math.max(0, Number.isInteger(keepBlankRows) ? keepBlankRows : 16);
    return { bitmap: new Uint8Array(bytesPerRow * blankHeight), widthDots, heightDots: blankHeight };
  }
  const inkHeight = lastInkRow - firstInkRow + 1;
  const blankRows = Math.max(0, Number.isInteger(keepBlankRows) ? keepBlankRows : 16);
  const croppedHeight = inkHeight + blankRows;
  const cropped = new Uint8Array(bytesPerRow * croppedHeight);
  cropped.set(bitmap.slice(firstInkRow * bytesPerRow, (lastInkRow + 1) * bytesPerRow));
  return { bitmap: cropped, widthDots, heightDots: croppedHeight };
}

async function sendBluetoothBytes(device, characteristic, bytes, options = {}) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  let offset = 0;
  const startedAt = Date.now();
  const configuredChunkSize = [100, 180, 240].includes(Number(options.chunkSize))
    ? Number(options.chunkSize)
    : 240;
  let chunkSize = configuredChunkSize;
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
    let lastError;
    let writeSucceeded = false;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        if (useWithoutResponse) {
          await characteristic.writeValueWithoutResponse(chunk);
        } else if (typeof characteristic.writeValueWithResponse === 'function') {
          await characteristic.writeValueWithResponse(chunk);
        } else {
          await writeChunk(characteristic, chunk);
        }
        lastError = null;
        writeSucceeded = true;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!writeSucceeded) {
      const errorMessage = lastError?.message || String(lastError);
      throw new Error(`Bluetooth write failed for chunk at byte ${offset} after 4 attempts: ${errorMessage}`);
    }
    offset += chunk.length;
    onProgress({ sent: offset, total: data.length, elapsedMs: Date.now() - startedAt });
    if (offset < data.length) await wait(options.delayMs === undefined ? 10 : Math.max(0, Number(options.delayMs) || 0));
  }
  console.log(`[Bluetooth send complete] time=${new Date().toISOString()} bytes=${offset} device=${deviceLabel}`);
  return { sent: offset, total: data.length, elapsedMs: Date.now() - startedAt };
}

async function sendBluetoothLabelJobs(device, characteristic, jobs, options = {}) {
  if (!Array.isArray(jobs) || jobs.length === 0 || jobs.some((job) => !(job instanceof Uint8Array) || job.length === 0)) {
    throw new Error('Bluetooth label output must contain non-empty jobs.');
  }
  const configuredLabelDelay = Number(options.labelDelayMs);
  const labelDelayMs = Number.isFinite(configuredLabelDelay)
    ? Math.max(300, Math.round(configuredLabelDelay))
    : 700;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const sendOptions = { ...options };
  delete sendOptions.onProgress;
  const startedAt = Date.now();
  const totalBytes = jobs.reduce((sum, job) => sum + job.length, 0);

  for (let index = 0; index < jobs.length; index += 1) {
    onProgress({ current: index + 1, total: jobs.length, sent: index });
    try {
      await sendBluetoothBytes(device, characteristic, jobs[index], sendOptions);
    } catch (error) {
      throw new Error(`Printing stopped after ${index}/${jobs.length} labels were sent: ${error.message}`);
    }
    if (index < jobs.length - 1) await wait(labelDelayMs);
  }

  return {
    sent: jobs.length,
    total: jobs.length,
    totalBytes,
    elapsedMs: Date.now() - startedAt,
  };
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
  const weightsAndSizes = [
    [600, 20], [600, 22], [600, 24],
    [700, 18], [700, 20], [700, 22], [700, 24], [700, 32], [700, 36],
  ];
  const fontLoads = [];
  for (const [weight, size] of weightsAndSizes) {
    fontLoads.push(document.fonts.load(`${weight} ${size}px "Inter"`));
    fontLoads.push(document.fonts.load(`${weight} ${size}px "Noto Sans Bengali"`));
  }
  await Promise.all(fontLoads);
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
  const bandSize = heightDots <= 1600 ? heightDots : 512;
  for (let bandY = 0; bandY < heightDots; bandY += bandSize) {
    const bandHeight = Math.min(bandSize, heightDots - bandY);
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

async function buildReceiptEscPosBitmap(element, paperWidth = '80mm', options = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('Bluetooth receipt rendering requires a browser.');
  }
  const layout = calculateReceiptCanvasLayout(paperWidth, options.leftMargin, options.rightMargin);
  const widthDots = layout.canvasWidth;
  const visible = element || findVisibleReceiptElement();
  if (!visible) throw new Error('The printable receipt DOM is not available.');
  const source = visible.cloneNode(true);
  let clone = null;
  let wrapper = null;
  clone = buildBluetoothReceiptLayout(source, layout.contentWidth, options.printBarcode !== false);
  wrapper = document.createElement('div');
  clone.style.cssText = [
    'display:block',
    'visibility:visible',
    'opacity:1',
    'position:relative',
    'left:0',
    'top:0',
    `width:${layout.contentWidth}px`,
    'max-width:none',
    'height:auto',
    'min-height:0',
    'overflow:visible',
    'z-index:0',
    'pointer-events:none',
    'background:#ffffff',
    'box-sizing:border-box',
    'padding:0 8px',
    'color:#000000',
    'font-family:"Inter","Noto Sans Bengali",Arial,sans-serif',
    'font-size:24px',
    'font-weight:600',
    'line-height:1.35',
  ].join(';');
  clone.querySelectorAll('*').forEach((node) => {
    node.style.color = '#000000';
    node.style.opacity = '1';
  });
  wrapper.className = [
    visible.parentElement?.className || '',
    visible.className || '',
  ].filter(Boolean).join(' ');
  for (const ancestor of [visible.parentElement, visible]) {
    if (!ancestor) continue;
    const styles = window.getComputedStyle(ancestor);
    for (let index = 0; index < styles.length; index += 1) {
      const property = styles[index];
      if (property.startsWith('--')) wrapper.style.setProperty(property, styles.getPropertyValue(property));
    }
  }
  wrapper.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    `width:${widthDots}px`,
    'height:auto',
    'min-height:0',
    'overflow:visible',
    'visibility:visible',
    `z-index:-1`,
    'background:#ffffff',
    `padding-left:${layout.left}px`,
    `padding-right:${layout.right}px`,
    'box-sizing:border-box',
  ].join(';');
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);
  try {
    await waitForReceiptCaptureAssets(wrapper);
    const rect = wrapper.getBoundingClientRect();
    const measuredElementWidth = widthDots;
    const measuredElementHeight = Math.max(
      0,
      wrapper.scrollHeight,
      wrapper.offsetHeight,
      rect.height,
    );
    let elementWidth = layout.contentWidth;
    let elementHeight = Math.max(1, Math.ceil(measuredElementHeight));
    let usedFallback = false;
    const html2canvasModule = await import('html2canvas');
    const html2canvas = html2canvasModule.default;
    const renderedCanvas = await html2canvas(clone, {
      scale: 1,
      width: measuredElementWidth,
      height: elementHeight,
      windowWidth: measuredElementWidth,
      windowHeight: Math.ceil(elementHeight),
      backgroundColor: '#ffffff',
      foreignObjectRendering: false,
      useCORS: true,
      allowTaint: false,
      logging: false,
    });
    const primaryCanvas = document.createElement('canvas');
    primaryCanvas.width = widthDots;
    primaryCanvas.height = elementHeight;
    const primaryContext = primaryCanvas.getContext('2d', { willReadFrequently: true });
    if (!primaryContext) throw new Error('Canvas 2D context is unavailable.');
    primaryContext.fillStyle = '#ffffff';
    primaryContext.fillRect(0, 0, widthDots, elementHeight);
    primaryContext.drawImage(
      renderedCanvas,
      0,
      0,
      renderedCanvas.width,
      renderedCanvas.height,
      layout.left,
      0,
      elementWidth,
      elementHeight,
    );
    let rgba = primaryContext.getImageData(0, 0, widthDots, elementHeight).data;
    const threshold = getDarknessThreshold(options.darkness);
    let blackPixelCountBeforeThreshold = countBlackPixels(rgba, widthDots, elementHeight, threshold);
    if (shouldUseReceiptFallback(measuredElementHeight, blackPixelCountBeforeThreshold)) {
      usedFallback = true;
      await waitForReceiptCaptureAssets(clone);
      const fallbackRect = clone.getBoundingClientRect();
      if (fallbackRect.width <= 0 || fallbackRect.height <= 0) {
        throw new Error('Bluetooth receipt clone has zero size.');
      }
      const fallbackCanvas = await html2canvas(clone, {
        scale: 1,
        width: fallbackRect.width,
        height: fallbackRect.height,
        windowWidth: Math.ceil(fallbackRect.width),
        windowHeight: Math.ceil(fallbackRect.height),
        backgroundColor: '#ffffff',
        foreignObjectRendering: false,
        useCORS: true,
        allowTaint: false,
        logging: false,
      });
      elementWidth = layout.contentWidth;
      elementHeight = Math.max(1, Math.ceil(fallbackRect.height * (elementWidth / fallbackRect.width)));
      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = widthDots;
      finalCanvas.height = elementHeight;
      const finalContext = finalCanvas.getContext('2d', { willReadFrequently: true });
      if (!finalContext) throw new Error('Canvas 2D context is unavailable.');
      finalContext.fillStyle = '#ffffff';
      finalContext.fillRect(0, 0, widthDots, elementHeight);
      finalContext.drawImage(
        fallbackCanvas,
        0,
        0,
        fallbackCanvas.width,
        fallbackCanvas.height,
        layout.left,
        0,
        elementWidth,
        elementHeight,
      );
      rgba = finalContext.getImageData(0, 0, widthDots, elementHeight).data;
      blackPixelCountBeforeThreshold = countBlackPixels(rgba, widthDots, elementHeight, threshold);
    }
    const heightDots = Math.max(1, Math.ceil(elementHeight));
    const canvas = document.createElement('canvas');
    canvas.width = widthDots;
    canvas.height = heightDots;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, widthDots, heightDots);
    if (usedFallback) {
      const fallbackImage = document.createElement('canvas');
      fallbackImage.width = widthDots;
      fallbackImage.height = heightDots;
      const fallbackContext = fallbackImage.getContext('2d', { willReadFrequently: true });
      if (!fallbackContext) throw new Error('Canvas 2D context is unavailable.');
      fallbackContext.fillStyle = '#ffffff';
      fallbackContext.fillRect(0, 0, widthDots, heightDots);
      fallbackContext.putImageData(new ImageData(new Uint8ClampedArray(rgba), widthDots, heightDots), 0, 0);
      context.drawImage(fallbackImage, 0, 0);
    } else {
      context.drawImage(primaryCanvas, 0, 0);
    }
    const rawBitmap = encodeBitmap1Bit(rgba, widthDots, heightDots, threshold);
    const cropped = cropFullyWhiteRows(rawBitmap, widthDots, heightDots, 16);
    const bitmap = cropped.bitmap;
    const finalHeight = cropped.heightDots;
    const blackPixelCount = countBlackBitmapPixels(bitmap, widthDots, finalHeight);
    const fullyWhite = blackPixelCountBeforeThreshold === 0 || blackPixelCount === 0;
    const previewCanvas = document.createElement('canvas');
    previewCanvas.width = widthDots;
    previewCanvas.height = finalHeight;
    const previewContext = previewCanvas.getContext('2d', { willReadFrequently: true });
    if (!previewContext) throw new Error('Canvas 2D context is unavailable.');
    previewContext.fillStyle = '#ffffff';
    previewContext.fillRect(0, 0, widthDots, finalHeight);
    previewContext.fillStyle = '#000000';
    for (let y = 0; y < finalHeight; y += 1) {
      for (let byteX = 0; byteX < Math.ceil(widthDots / 8); byteX += 1) {
        const packed = bitmap[y * Math.ceil(widthDots / 8) + byteX];
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteX * 8 + bit;
          if (x >= widthDots) break;
          if ((packed & (0x80 >> bit)) !== 0) previewContext.fillRect(x, y, 1, 1);
        }
      }
    }
    const previewUrl = previewCanvas.toDataURL('image/png');
    return {
      bytes: buildEscPosReceiptBands(widthDots, finalHeight, bitmap),
      previewUrl,
      widthDots,
      heightDots: finalHeight,
      elementWidth: layout.contentWidth,
      elementHeight: finalHeight,
      canvasWidth: canvas.width,
      canvasHeight: finalHeight,
      measuredElementWidth,
      measuredElementHeight,
      blackPixelCountBeforeThreshold,
      blackPixelCount,
      fullyWhite,
      debug: usedFallback
        ? `Used fallback render · Measured ${measuredElementWidth}x${Math.ceil(measuredElementHeight)} · Final canvas height ${finalHeight}px`
        : fullyWhite
          ? `Debug: canvas is fully white or receipt element produced no dark pixels. · Final canvas height ${finalHeight}px`
          : `Final canvas height ${finalHeight}px`,
      blackByteCount: countBlackBitmapBytes(bitmap),
    };
  } finally {
    if (wrapper?.parentNode) wrapper.parentNode.removeChild(wrapper);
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

function buildBluetoothSpeedTestJob(receiptBytes, presetLabel) {
  const encoder = new TextEncoder();
  const label = encoder.encode(`Speed ${presetLabel}\n`);
  return concatBytes([
    Uint8Array.of(0x1b, 0x40),
    label,
    Uint8Array.of(0x0a),
    receiptBytes instanceof Uint8Array ? receiptBytes : Uint8Array.from(receiptBytes),
  ]);
}

module.exports = {
  OPTIONAL_SERVICES,
  buildBluetoothLabelBytes,
  createLabelPreviewRgba,
  getCenteredLabelBarcodeLayout,
  packLabelBitmap,
  calculateReceiptCanvasLayout,
  cropFullyWhiteRows,
  buildReceiptEscPosBitmap,
  buildReceiptTsplBitmap,
  buildEscPosReceiptBands,
  buildBluetoothTestPrintBytes,
  buildBluetoothSpeedTestJob,
  BLUETOOTH_SPEED_PRESETS,
  buildTsplBitmap,
  countBlackBitmapBytes,
  countBlackBitmapPixels,
  countBlackPixels,
  createBluetoothConnectionManager,
  discoverWritableCharacteristic,
  encodeBitmap1Bit,
  findVisibleReceiptElement,
  getDarknessThreshold,
  shouldUseReceiptFallback,
  getBluetoothChunkSize,
  getBluetoothStatusText,
  getLastPrinterId,
  getPrinterSettings,
  normalizePrinterSettings,
  rememberPrinter,
  sendBluetoothBytes,
  sendBluetoothLabelJobs,
  savePrinterSettings,
};
