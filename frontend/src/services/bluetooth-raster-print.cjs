const { getCode128Layout, getLabelSize } = require('./barcodeEngine');
const { getCode39Runs } = require('./code39.cjs');
const { formatLineQuantity } = require('./stock-units.cjs');
const { paymentMethodLabel } = require('./pos-screen-utils.cjs');

const ESC = 0x1b;
const GS = 0x1d;
const DOTS_PER_MM = 8;
const RECEIPT_WIDTH = 576;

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

function textBytes(value) {
  return Uint8Array.from([...String(value)].map((char) => char.charCodeAt(0) & 0xff));
}

function encodeRaster(width, height, rgba, threshold = 155) {
  const bytesPerRow = Math.ceil(width / 8);
  const output = [];
  for (let row = 0; row < height; row += 24) {
    const bandHeight = Math.min(24, height - row);
    output.push(GS, 0x76, 0x30, 0x00,
      bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
      bandHeight & 0xff, (bandHeight >> 8) & 0xff);
    for (let y = row; y < row + bandHeight; y += 1) {
      for (let byteColumn = 0; byteColumn < bytesPerRow; byteColumn += 1) {
        let packed = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteColumn * 8 + bit;
          if (x >= width) continue;
          const pixel = (y * width + x) * 4;
          if (rgba[pixel + 3] === 0) continue;
          const luminance = rgba[pixel] * 0.299 + rgba[pixel + 1] * 0.587 + rgba[pixel + 2] * 0.114;
          if (luminance < threshold) packed |= 0x80 >> bit;
        }
        output.push(packed);
      }
    }
  }
  return new Uint8Array(output);
}

function drawCode128(context, value, centerX, y, barHeight) {
  const layout = getCode128Layout(value);
  const moduleWidth = 2;
  const startX = Math.round(centerX - (layout.totalModules * moduleWidth) / 2);
  let index = 0;
  while (index < layout.modules.length) {
    const isBar = layout.modules[index];
    const start = index;
    while (index + 1 < layout.modules.length && layout.modules[index + 1] === isBar) index += 1;
    if (isBar) {
      const runStart = startX + (layout.quietModules + start) * 2;
      context.fillRect(runStart, y, (index - start + 1) * 2, barHeight);
    }
    index += 1;
  }
  return layout;
}

function drawWrappedCenteredText(context, value, centerX, startY, maxWidth, lineHeight, maxLines = 2) {
  const measureWidth = (text) => (
    typeof context.measureText === 'function'
      ? context.measureText(text).width
      : String(text).length * 8
  );
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (measureWidth(next) <= maxWidth) {
      line = next;
      return;
    }
    if (line) lines.push(line);
    line = word;
  });
  if (line) lines.push(line);
  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    visible[maxLines - 1] = `${visible[maxLines - 1].replace(/[.]+$/, '')}...`;
  }
  visible.forEach((text, index) => context.fillText(text, centerX, startY + index * lineHeight));
  return visible.length * lineHeight;
}

function buildBluetoothLabelBytes(labels, labelType, sizeKey, createCanvas, xOffsetMm = 15, yOffsetMm = 3, onBitmap = null) {
  const size = getLabelSize(sizeKey);
  const dimensions = sizeKey === '32x18'
    ? { width: 256, height: 144 }
    : sizeKey === '38x25'
      ? { width: 304, height: 200 }
      : { width: Math.round(size.width * DOTS_PER_MM), height: Math.round(size.height * DOTS_PER_MM) };
  const xOffsetDots = Math.max(0, Math.round(Number(xOffsetMm) * DOTS_PER_MM));
  const yOffsetDots = Math.max(0, Math.round(Number(yOffsetMm) * DOTS_PER_MM));
  const sizeWidthMm = Math.max(1, Math.round((size.width + Number(xOffsetMm)) * 10) / 10);
  const jobs = [];

  labels.forEach((label) => {
    const canvas = createCanvas(dimensions.width, dimensions.height);
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, dimensions.width, dimensions.height);
    context.fillStyle = '#000';
    context.textAlign = 'center';
    context.textBaseline = 'top';

    const compact = sizeKey === '32x18';
    const large = sizeKey === '50x30';
    const brandY = compact ? 4 : large ? 8 : 7;
    const nameY = compact ? 22 : large ? 36 : 30;
    const barY = compact ? 52 : large ? 100 : 72;
    const barHeight = compact ? 42 : large ? 82 : 66;
    context.font = large ? '700 24px Arial' : compact ? '700 14px Arial' : '700 18px Arial';
    context.fillText('PureBazar', dimensions.width / 2, brandY);

    context.font = compact ? '700 13px Arial' : large ? '700 20px Arial' : '700 16px Arial';
    drawWrappedCenteredText(
      context,
      label.displayName || label.name,
      dimensions.width / 2,
      nameY,
      dimensions.width - (compact ? 24 : 32),
      compact ? 13 : 19,
      compact ? 2 : 2,
    );

    drawCode128(context, label.barcode, dimensions.width / 2, barY, barHeight);
    context.font = compact ? '700 10px Arial' : '700 12px Arial';
    context.fillText(label.barcode, dimensions.width / 2, barY + barHeight + (compact ? 3 : 5));

    if (labelType === 'price') {
      context.font = compact ? '700 12px Arial' : large ? '700 22px Arial' : '700 18px Arial';
      const priceY = compact ? 116 : large ? 198 : 166;
      if (label.originalPrice) {
        context.fillText(`BDT ${label.originalPrice}  /  BDT ${label.price}`, dimensions.width / 2, priceY);
      } else {
        context.fillText(`BDT ${label.price}`, dimensions.width / 2, priceY);
      }
    }

    const image = context.getImageData(0, 0, dimensions.width, dimensions.height);
    const bytesPerRow = Math.ceil(dimensions.width / 8);
    const bitmap = [];
    let blackPixelCount = 0;
    for (let y = 0; y < dimensions.height; y += 1) {
      for (let byteColumn = 0; byteColumn < bytesPerRow; byteColumn += 1) {
        let packed = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteColumn * 8 + bit;
          if (x >= dimensions.width) continue;
          const pixel = (y * dimensions.width + x) * 4;
          const luminance = image.data[pixel] * 0.299 + image.data[pixel + 1] * 0.587 + image.data[pixel + 2] * 0.114;
          const isBlack = image.data[pixel + 3] > 0 && luminance < 155;
          if (isBlack) {
            packed |= 0x80 >> bit;
            blackPixelCount += 1;
            image.data[pixel] = image.data[pixel + 1] = image.data[pixel + 2] = 0;
          } else {
            image.data[pixel] = image.data[pixel + 1] = image.data[pixel + 2] = 255;
          }
          image.data[pixel + 3] = 255;
        }
        bitmap.push(packed);
      }
    }
    if (blackPixelCount === 0) throw new Error('The label bitmap has no black pixels. Nothing was sent.');
    if (typeof context.putImageData === 'function') context.putImageData(image, 0, 0);
    if (typeof onBitmap === 'function') {
      onBitmap({ canvas, width: dimensions.width, height: dimensions.height, rgba: image.data });
    }
    const bitmapBytes = Uint8Array.from(bitmap);
    if (bitmapBytes.length !== bytesPerRow * dimensions.height) {
      throw new Error(`Invalid label bitmap length: expected ${bytesPerRow * dimensions.height}, received ${bitmapBytes.length}.`);
    }
    const header = textBytes(`SIZE ${sizeWidthMm} mm,${size.height} mm\r\nGAP 2 mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP ${xOffsetDots},${yOffsetDots},${bytesPerRow},${dimensions.height},0\r\n`);
    jobs.push(concat([header, bitmapBytes, textBytes('\r\nPRINT 1\r\n')]));
  });
  return concat([Uint8Array.of(ESC, 0x40), ...jobs]);
}

function wrap(value, columns) {
  const words = String(value || '').trim().split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= columns) line = next;
    else {
      if (line) lines.push(line);
      line = word.length <= columns ? word : word.slice(0, columns);
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function money(value) {
  return (Math.round((Number(value) + Number.EPSILON) * 100) / 100).toFixed(2);
}

function buildBluetoothReceiptBytes(receipt, createCanvas, logo = null, onBitmap = null) {
  if (typeof createCanvas !== 'function') throw new Error('A canvas factory is required.');
  const canvas = createCanvas(RECEIPT_WIDTH, 1200);
  canvas.width = RECEIPT_WIDTH;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, RECEIPT_WIDTH, 1200);
  context.fillStyle = '#000';
  context.textBaseline = 'top';
  let y = 8;

  if (logo?.width && logo?.height && logo?.rgba) {
    const logoHeight = Math.min(160, logo.height);
    if (typeof context.putImageData === 'function' && typeof ImageData !== 'undefined') {
      context.putImageData(new ImageData(logo.rgba, logo.width, logo.height), Math.floor((576 - logo.width) / 2), y);
    }
    y += logoHeight + 8;
  }
  context.textAlign = 'center';
  context.font = '700 28px Arial';
  context.fillText('PureBazar', 288, y); y += 34;
  context.font = '700 18px Arial';
  context.fillText(new Date(receipt.soldAt || Date.now()).toLocaleString(), 288, y); y += 24;
  context.fillText(`Invoice: ${receipt.orderNumber || ''}`, 288, y); y += 24;
  if (receipt.isReprint) { context.fillText('COPY - Reprint', 288, y); y += 24; }

  context.textAlign = 'left';
  context.font = '700 16px monospace';
  context.fillText('-'.repeat(72), 4, y); y += 22;
  context.fillText('Item', 4, y);
  context.fillText('Qty', 360, y);
  context.fillText('Price', 430, y);
  context.fillText('Total', 510, y); y += 24;

  for (const line of receipt.lines || []) {
    const nameLines = wrap(line.productName || '', 36);
    nameLines.forEach((nameLine, index) => {
      context.font = '700 16px monospace';
      context.fillText(nameLine, 4, y);
      if (index === 0) {
        context.fillText(formatLineQuantity(line), 360, y);
        context.fillText(money(line.mrp), 430, y);
        context.fillText(money(line.total), 510, y);
      }
      y += 22;
    });
  }
  context.fillText('-'.repeat(72), 4, y); y += 22;
  context.textAlign = 'right';
  context.fillText(`Subtotal ${money(receipt.subtotal)}`, 572, y); y += 22;
  if (Number(receipt.otherDiscountAmount) > 0) { context.fillText(`Discount -${money(receipt.otherDiscountAmount)}`, 572, y); y += 22; }
  if (Number(receipt.shareholderDiscountAmount) > 0) { context.fillText(`Member discount -${money(receipt.shareholderDiscountAmount)}`, 572, y); y += 22; }
  if (Number(receipt.vatAmount) > 0) { context.fillText(`VAT ${money(receipt.vatAmount)}`, 572, y); y += 22; }
  context.font = '700 22px monospace';
  context.fillText(`TOTAL (BDT) ${money(receipt.grandTotal)}`, 572, y); y += 30;
  context.font = '700 16px monospace';
  for (const payment of receipt.payments || []) {
    context.fillText(`${paymentMethodLabel(payment.method)} ${money(payment.amount)}`, 572, y); y += 22;
  }
  y += 10;

  context.textAlign = 'center';
  try {
    const runs = getCode39Runs(receipt.orderNumber || '');
    const totalModules = runs.reduce((sum, run) => sum + run.width, 0);
    const moduleWidth = 2;
    let x = Math.floor((576 - totalModules * moduleWidth) / 2);
    runs.forEach((run) => {
      if (run.bar) context.fillRect(x, y, run.width * moduleWidth, 60);
      x += run.width * moduleWidth;
    });
  } catch {}
  y += 68;
  context.font = '700 16px monospace';
  context.fillText(receipt.orderNumber || '', 288, y); y += 22;
  context.fillText('Thank you for shopping!', 288, y); y += 30;

  canvas.height = 1200;
  const image = context.getImageData(0, 0, 576, 1200);
  let blackPixelCount = 0;
  for (let index = 0; index < image.data.length; index += 4) {
    const luminance = image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114;
    const isBlack = image.data[index + 3] > 0 && luminance < 155;
    if (isBlack) blackPixelCount += 1;
    image.data[index] = image.data[index + 1] = image.data[index + 2] = isBlack ? 0 : 255;
    image.data[index + 3] = 255;
  }
  if (blackPixelCount === 0) throw new Error('The receipt bitmap has no black pixels. Nothing was sent.');
  if (typeof context.putImageData === 'function') context.putImageData(image, 0, 0);
  if (typeof onBitmap === 'function') {
    onBitmap({ canvas, width: 576, height: 1200, rgba: image.data });
  }
  const raster = encodeRaster(576, 1200, image.data, 155);
  return {
    width: 576,
    height: canvas.height,
    bytes: concat([Uint8Array.of(ESC, 0x40), raster, Uint8Array.of(0x0a, 0x0a, GS, 0x56, 0x00)]),
  };
}

module.exports = { buildBluetoothLabelBytes, buildBluetoothReceiptBytes, encodeRaster };
