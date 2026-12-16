const { getBluetoothCode128Modules } = require('./barcodeEngine');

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

function getLabelDimensions(sizeKey) {
  if (sizeKey === '38x25') return { width: 304, height: 200, widthMm: 38, heightMm: 25 };
  if (sizeKey === '32x18') return { width: 256, height: 144, widthMm: 32, heightMm: 18 };
  throw new Error('Bluetooth label printing supports only 38x25 and 32x18.');
}

function getCenteredLabelBarcodeLayout(value, sizeKey) {
  const { width } = getLabelDimensions(sizeKey);
  const modules = getBluetoothCode128Modules(value);
  const moduleWidth = 2;
  const barsWidth = modules.length * moduleWidth;
  const leftGap = Math.floor((width - barsWidth) / 2);
  const rightGap = width - barsWidth - leftGap;
  if (leftGap < 20 || rightGap < 20) {
    throw new Error(`Barcode ${value} is too wide for a ${sizeKey} label with 2-dot modules and 20-dot quiet zones.`);
  }
  return { modules, moduleWidth, barsWidth, leftGap, rightGap };
}

function packLabelBitmap(rgba, width, height, invert = false, threshold = 155) {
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
      const isSet = invert ? !isBlack : isBlack;
      if (isSet) output[y * bytesPerRow + Math.floor(x / 8)] |= 0x80 >> (x % 8);
    }
  }
  return output;
}

function measureText(context, value) {
  return typeof context.measureText === 'function'
    ? context.measureText(value).width
    : String(value).length * 8;
}

function wrapName(context, value, maxWidth, startingSize) {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) throw new Error('Bluetooth label product name is empty.');
  for (let fontSize = startingSize; fontSize >= 7; fontSize -= 1) {
    context.font = `700 ${fontSize}px Arial, sans-serif`;
    const tokens = [];
    words.forEach((word) => {
      if (measureText(context, word) <= maxWidth) {
        tokens.push(word);
        return;
      }
      let chunk = '';
      for (const character of word) {
        if (chunk && measureText(context, `${chunk}${character}`) > maxWidth) {
          tokens.push(chunk);
          chunk = character;
        } else {
          chunk += character;
        }
      }
      if (chunk) tokens.push(chunk);
    });
    const lines = [];
    let line = '';
    tokens.forEach((token) => {
      const next = line ? `${line} ${token}` : token;
      if (measureText(context, next) <= maxWidth) {
        line = next;
      } else {
        if (line) lines.push(line);
        line = token;
      }
    });
    if (line) lines.push(line);
    if (lines.length <= 2 && lines.every((text) => measureText(context, text) <= maxWidth)) {
      return { lines, fontSize, lineHeight: Math.ceil(fontSize * 1.1) };
    }
  }
  throw new Error('Product name cannot fit on two Bluetooth label lines.');
}

function fitFont(context, text, maxWidth, startingSize) {
  for (let fontSize = startingSize; fontSize >= 7; fontSize -= 1) {
    context.font = `700 ${fontSize}px Arial, sans-serif`;
    if (measureText(context, text) <= maxWidth) return fontSize;
  }
  throw new Error('Label text cannot fit inside the printable area.');
}

function drawLabel(context, label, labelType, sizeKey, dimensions) {
  const compact = sizeKey === '32x18';
  const centerX = dimensions.width / 2;
  const name = wrapName(context, label.displayName || label.name, dimensions.width - 16, compact ? 14 : 18);
  const barcode = getCenteredLabelBarcodeLayout(label.barcode, sizeKey);
  const barcodeHeight = compact ? 38 : 56;
  const numberFontSize = fitFont(context, String(label.barcode), dimensions.width - 16, compact ? 10 : 12);
  const priceText = labelType === 'price'
    ? (label.originalPrice
      ? `BDT ${label.originalPrice} / BDT ${label.price}`
      : `BDT ${label.price}`)
    : '';
  const priceFontSize = priceText ? fitFont(context, priceText, dimensions.width - 16, compact ? 12 : 15) : 0;
  const nameHeight = name.lines.length * name.lineHeight;
  const numberHeight = compact ? 11 : 13;
  const priceHeight = priceText ? (compact ? 13 : 16) : 0;
  const blocks = [
    { type: 'name', height: nameHeight },
    { type: 'barcode', height: barcodeHeight },
    { type: 'number', height: numberHeight },
    ...(priceText ? [{ type: 'price', height: priceHeight }] : []),
  ];
  const contentHeight = blocks.reduce((sum, block) => sum + block.height, 0);
  const gap = (dimensions.height - 16 - contentHeight) / (blocks.length - 1);
  if (!Number.isFinite(gap) || gap < 0) throw new Error('Label content does not fit without overlap.');

  context.fillStyle = '#fff';
  context.fillRect(0, 0, dimensions.width, dimensions.height);
  context.fillStyle = '#000';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  let y = 8;
  context.font = `700 ${name.fontSize}px Arial, sans-serif`;
  name.lines.forEach((line, index) => {
    context.fillText(line, centerX, y + (index * name.lineHeight) + (name.lineHeight / 2));
  });
  y += nameHeight + gap;

  const barcodeY = y;
  let moduleIndex = 0;
  while (moduleIndex < barcode.modules.length) {
    const isBar = barcode.modules[moduleIndex];
    const start = moduleIndex;
    while (moduleIndex + 1 < barcode.modules.length && barcode.modules[moduleIndex + 1] === isBar) moduleIndex += 1;
    if (isBar) {
      context.fillRect(
        barcode.leftGap + (start * barcode.moduleWidth),
        barcodeY,
        (moduleIndex - start + 1) * barcode.moduleWidth,
        barcodeHeight,
      );
    }
    moduleIndex += 1;
  }
  y += barcodeHeight + gap;

  context.font = `700 ${numberFontSize}px Arial, sans-serif`;
  context.fillText(String(label.barcode), centerX, y + numberHeight / 2);
  y += numberHeight + gap;

  if (priceText) {
    context.font = `700 ${priceFontSize}px Arial, sans-serif`;
    context.fillText(priceText, centerX, y + priceHeight / 2);
  }
  return barcode;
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
    drawLabel(context, label, labelType, sizeKey, dimensions);
    const image = context.getImageData(0, 0, dimensions.width, dimensions.height);
    let labelBlackPixelCount = 0;
    for (let offset = 0; offset < image.data.length; offset += 4) {
      const luminance = image.data[offset] * 0.299 + image.data[offset + 1] * 0.587 + image.data[offset + 2] * 0.114;
      if (image.data[offset + 3] > 0 && luminance < 155) labelBlackPixelCount += 1;
    }
    if (labelBlackPixelCount === 0) throw new Error('The label bitmap has no black pixels. Nothing was sent.');
    blackPixelCount += labelBlackPixelCount * copies;
    if (typeof onBitmap === 'function') {
      onBitmap({ canvas, width: dimensions.width, height: dimensions.height, rgba: image.data });
    }
    const bitmap = packLabelBitmap(image.data, dimensions.width, dimensions.height, options.invertLabel === true);
    if (bitmap.length !== bytesPerRow * dimensions.height) {
      throw new Error(`Invalid label bitmap length: expected ${bytesPerRow * dimensions.height}, received ${bitmap.length}.`);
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
  };
}

module.exports = {
  buildBluetoothLabelBytes,
  getCenteredLabelBarcodeLayout,
  packLabelBitmap,
};
