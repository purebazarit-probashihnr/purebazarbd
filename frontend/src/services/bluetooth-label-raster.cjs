const {
  drawLabel,
  getCenteredLabelBarcodeLayout,
  getLabelDimensions,
} = require('./bluetooth-label-layout.cjs');

function concat(parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  parts.forEach((part) => {
    const bytes = part instanceof Uint8Array ? part : Uint8Array.from(part);
    output.set(bytes, offset);
    offset += bytes.length;
  });
  return output;
}

function packLabelBitmap(rgba, width, height, threshold = 155) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('Bitmap dimensions must be positive whole numbers.');
  }
  if (!rgba || rgba.length < width * height * 4) throw new Error('Bitmap pixel data is incomplete.');
  const bytesPerRow = Math.ceil(width / 8);
  const output = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = (y * width + x) * 4;
      const luminance = rgba[pixel] * 0.299 + rgba[pixel + 1] * 0.587 + rgba[pixel + 2] * 0.114;
      const isBlack = rgba[pixel + 3] > 0 && luminance < threshold;
      const byteIndex = y * bytesPerRow + Math.floor(x / 8);
      const mask = 0x80 >> (x % 8);
      if (isBlack) output[byteIndex] |= mask;
    }
  }
  for (let index = 0; index < output.length; index += 1) output[index] ^= 0xff;
  return output;
}

function createLabelPreviewRgba(bitmap, width, height) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const bytesPerRow = Math.ceil(width / 8);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = (y * width + x) * 4;
      const isWhite = bitmap[y * bytesPerRow + Math.floor(x / 8)] & (0x80 >> (x % 8));
      const color = isWhite ? 255 : 0;
      rgba[pixel] = color;
      rgba[pixel + 1] = color;
      rgba[pixel + 2] = color;
      rgba[pixel + 3] = 255;
    }
  }
  return rgba;
}

function normalizeOffset(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  const bounded = Math.min(40, Math.max(-40, number));
  return Math.sign(bounded) * Math.round(Math.abs(bounded) / 2) * 2;
}

function buildBluetoothLabelBytes(labels, labelType, sizeKey, createCanvas, options = {}, onBitmap = null) {
  if (!Array.isArray(labels) || !labels.length) throw new Error('Select at least one product to print.');
  if (!['barcode', 'price'].includes(labelType)) throw new Error('Label type must be barcode or price.');
  if (typeof createCanvas !== 'function') throw new Error('A canvas factory is required.');
  const dimensions = getLabelDimensions(sizeKey);
  const bytesPerRow = Math.ceil(dimensions.width / 8);
  const xOffset = normalizeOffset(options.labelXOffsetDots);
  const yOffset = normalizeOffset(options.labelYOffsetDots);
  const header = new TextEncoder();
  const jobs = [];
  let blackPixelCount = 0;
  let firstLayout = null;
  const groupedLabels = [];
  labels.forEach((label) => {
    const key = JSON.stringify([label.displayName || label.name, label.barcode, label.price, label.originalPrice]);
    const last = groupedLabels[groupedLabels.length - 1];
    if (last?.key === key) last.copies += 1;
    else groupedLabels.push({ key, label, copies: 1 });
  });

  groupedLabels.forEach(({ label, copies }) => {
    const canvas = createCanvas(dimensions.width, dimensions.height);
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    const layout = drawLabel(context, label, labelType, sizeKey, dimensions);
    if (!firstLayout) firstLayout = layout;
    const image = context.getImageData(0, 0, dimensions.width, dimensions.height);
    let labelBlackPixelCount = 0;
    for (let offset = 0; offset < image.data.length; offset += 4) {
      const luminance = image.data[offset] * 0.299 + image.data[offset + 1] * 0.587 + image.data[offset + 2] * 0.114;
      if (image.data[offset + 3] > 0 && luminance < 155) labelBlackPixelCount += 1;
    }
    if (labelBlackPixelCount === 0) throw new Error('The label bitmap has no black pixels. Nothing was sent.');
    blackPixelCount += labelBlackPixelCount * copies;
    const bitmap = packLabelBitmap(image.data, dimensions.width, dimensions.height);
    if (bitmap.length !== bytesPerRow * dimensions.height) {
      throw new Error(`Invalid label bitmap length: expected ${bytesPerRow * dimensions.height}, received ${bitmap.length}.`);
    }
    if (typeof onBitmap === 'function') {
      onBitmap({ canvas, width: dimensions.width, height: dimensions.height, rgba: image.data, bitmap, layout });
    }
    const prefix = header.encode(
      `SIZE ${dimensions.widthMm} mm,${dimensions.heightMm} mm\r\nGAP 2 mm,0 mm\r\nCLS\r\nBITMAP ${xOffset},${yOffset},${bytesPerRow},${dimensions.height},0,`,
    );
    jobs.push(concat([prefix, bitmap, header.encode(`\r\nPRINT 1,${copies}`)]));
  });

  return {
    bytes: concat(jobs.flatMap((job, index) => (index ? [header.encode('\r\n'), job] : [job]))),
    width: dimensions.width,
    height: dimensions.height,
    widthMm: dimensions.widthMm,
    heightMm: dimensions.heightMm,
    blackPixelCount,
    layout: firstLayout,
    debug: firstLayout
      ? `Layout: ${firstLayout.contentHeight}/${dimensions.height - firstLayout.topMargin - firstLayout.bottomMargin} dots · Barcode quiet zones: ${firstLayout.barcode.leftGap}/${firstLayout.barcode.rightGap} dots`
      : '',
  };
}

module.exports = {
  buildBluetoothLabelBytes,
  createLabelPreviewRgba,
  getCenteredLabelBarcodeLayout,
  packLabelBitmap,
};
