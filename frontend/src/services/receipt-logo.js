const memoryCache = new Map();
const DB_NAME = 'purebazar-printer';
const STORE_NAME = 'receipt-logo';

function openLogoDatabase() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function readCachedLogo(source) {
  const database = await openLogoDatabase();
  if (!database) return null;
  return new Promise((resolve) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(source);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}

async function writeCachedLogo(source, value) {
  const database = await openLogoDatabase();
  if (!database) return;
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).put(value, source);
}

async function fetchLogoAsDataUrl(source) {
  let response;
  try {
    response = await fetch(source, { mode: 'cors', credentials: 'same-origin' });
  } catch (error) {
    throw new Error(`Failed to load logo asset "${source}": ${error.message || 'network or CORS request failed'}`);
  }
  if (!response.ok) throw new Error(`Failed to load logo asset "${source}": HTTP ${response.status}`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Failed to encode logo asset "${source}" as a data URL.`));
    reader.readAsDataURL(blob);
  });
}

function cropAndThreshold(canvas, width, height, maxWidth) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D context is unavailable.');
  context.drawImage(canvas.sourceImage, 0, 0);
  const source = context.getImageData(0, 0, width, height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const alpha = source.data[offset + 3];
      const luminance = source.data[offset] * 0.299 + source.data[offset + 1] * 0.587 + source.data[offset + 2] * 0.114;
      if (alpha > 0 && luminance < 248) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < left || bottom < top) {
    left = 0;
    top = 0;
    right = width - 1;
    bottom = height - 1;
  }

  const cropWidth = right - left + 1;
  const cropHeight = bottom - top + 1;
  const targetWidth = Math.min(maxWidth, cropWidth);
  const targetHeight = Math.max(1, Math.round(cropHeight * targetWidth / cropWidth));
  const output = document.createElement('canvas');
  output.width = targetWidth;
  output.height = targetHeight;
  const outputContext = output.getContext('2d', { willReadFrequently: true });
  outputContext.fillStyle = '#fff';
  outputContext.fillRect(0, 0, targetWidth, targetHeight);
  outputContext.drawImage(canvas.sourceImage, left, top, cropWidth, cropHeight, 0, 0, targetWidth, targetHeight);
  const pixels = outputContext.getImageData(0, 0, targetWidth, targetHeight);
  for (let offset = 0; offset < pixels.data.length; offset += 4) {
    if (pixels.data[offset + 3] === 0) {
      pixels.data[offset] = pixels.data[offset + 1] = pixels.data[offset + 2] = 255;
      pixels.data[offset + 3] = 255;
      continue;
    }
    const luminance = pixels.data[offset] * 0.299 + pixels.data[offset + 1] * 0.587 + pixels.data[offset + 2] * 0.114;
    const value = luminance < 155 ? 0 : 255;
    pixels.data[offset] = pixels.data[offset + 1] = pixels.data[offset + 2] = value;
    pixels.data[offset + 3] = 255;
  }
  outputContext.putImageData(pixels, 0, 0);
  return {
    width: targetWidth,
    height: targetHeight,
    rgba: pixels.data,
    dataUrl: output.toDataURL('image/png'),
  };
}

export async function prepareReceiptLogo(source, maxWidth = 320) {
  if (!source) return null;
  const cacheKey = `${source}:${maxWidth}`;
  if (memoryCache.has(cacheKey)) return memoryCache.get(cacheKey);

  const cached = await readCachedLogo(cacheKey);
  if (cached?.dataUrl) {
    const result = await loadPreparedLogo(cached.dataUrl, maxWidth);
    memoryCache.set(cacheKey, result);
    return result;
  }

  const dataUrl = await fetchLogoAsDataUrl(source);
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error(`Failed to decode logo asset "${source}" as an image.`));
    image.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.sourceImage = image;
  const prepared = cropAndThreshold(canvas, canvas.width, canvas.height, maxWidth);
  await writeCachedLogo(cacheKey, { dataUrl: prepared.dataUrl });
  const result = { width: prepared.width, height: prepared.height, rgba: prepared.rgba, dataUrl: prepared.dataUrl };
  memoryCache.set(cacheKey, result);
  return result;
}

async function loadPreparedLogo(dataUrl, maxWidth) {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
    image.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, rgba: pixels.data, dataUrl };
}
