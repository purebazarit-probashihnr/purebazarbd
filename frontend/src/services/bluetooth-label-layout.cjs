const { getBluetoothCode128Modules } = require('./barcodeEngine');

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

function measureText(context, value) {
  return typeof context.measureText === 'function'
    ? context.measureText(value).width
    : String(value).length * 8;
}

function wrapName(context, value, maxWidth, startingSize, minimumSize) {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) throw new Error('Bluetooth label product name is empty.');
  const fontSizes = startingSize === minimumSize ? [startingSize] : [startingSize, minimumSize];
  for (const fontSize of fontSizes) {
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

function measureTextAtSize(context, text, fontSize, weight) {
  context.font = `${weight} ${fontSize}px Arial, sans-serif`;
  return measureText(context, text);
}

function drawLabel(context, label, labelType, sizeKey, dimensions) {
  const compact = sizeKey === '32x18';
  const centerX = dimensions.width / 2;
  const topMargin = compact ? 6 : 10;
  const bottomMargin = compact ? 8 : 12;
  const gap = 4;
  const nameBarcodeGap = 6;
  const barsNumberGap = 4;
  const contentWidth = dimensions.width - 24;
  const name = wrapName(context, label.displayName || label.name, contentWidth, compact ? 12 : 16, compact ? 10 : 14);
  const barcode = getCenteredLabelBarcodeLayout(label.barcode, sizeKey);
  const barcodeHeight = compact ? 30 : 44;
  const numberFontSize = fitFont(context, String(label.barcode), contentWidth, compact ? 10 : 14);
  const nameHeight = name.lines.length * name.lineHeight;
  const numberHeight = compact ? 10 : 14;
  const hasOriginalPrice = labelType === 'price'
    && label.originalPrice !== undefined
    && label.originalPrice !== null
    && label.originalPrice !== ''
    && Number(label.originalPrice) > Number(label.price);
  let price = null;
  if (labelType === 'price') {
    const currentText = `BDT ${label.price}`;
    if (hasOriginalPrice) {
      const originalText = `BDT ${label.originalPrice}`;
      let originalFontSize = compact ? 10 : 16;
      let currentFontSize = compact ? 16 : 24;
      let originalWidth = measureTextAtSize(context, originalText, originalFontSize, 600);
      let currentWidth = measureTextAtSize(context, currentText, currentFontSize, 700);
      if (!compact && originalWidth + 14 + currentWidth > contentWidth) {
        originalFontSize = 14;
        currentFontSize = 22;
        originalWidth = measureTextAtSize(context, originalText, originalFontSize, 600);
        currentWidth = measureTextAtSize(context, currentText, currentFontSize, 700);
      }
      while (originalWidth + 14 + currentWidth > contentWidth && currentFontSize > 12) {
        originalFontSize -= 1;
        currentFontSize -= 1;
        originalWidth = measureTextAtSize(context, originalText, originalFontSize, 600);
        currentWidth = measureTextAtSize(context, currentText, currentFontSize, 700);
      }
      if (originalWidth + 14 + currentWidth > contentWidth) {
        throw new Error('Price row cannot fit inside the Bluetooth label.');
      }
      price = {
        originalText,
        currentText,
        originalFontSize,
        currentFontSize,
        originalWidth,
        currentWidth,
        width: originalWidth + 14 + currentWidth,
        height: compact ? 18 : 26,
      };
    } else {
      const fontSize = fitFont(context, currentText, contentWidth, compact ? 16 : 26);
      const width = measureTextAtSize(context, currentText, fontSize, 700);
      price = { currentText, currentFontSize: fontSize, currentWidth: width, width, height: compact ? 18 : 26 };
    }
  }
  const brand = { text: 'PureBazar', fontSize: compact ? 12 : 18, height: compact ? 14 : 18 };
  const contentHeight = brand.height + nameHeight + barcodeHeight + numberHeight + (price?.height || 0)
    + gap * (price ? 2 : 1) + nameBarcodeGap + barsNumberGap;
  const availableHeight = dimensions.height - topMargin - bottomMargin;
  const includeBrand = !compact || contentHeight <= availableHeight;
  const adjustedContentHeight = contentHeight - (includeBrand ? 0 : brand.height + gap);
  if (adjustedContentHeight > availableHeight) throw new Error('Label content does not fit without overlap.');

  context.fillStyle = '#fff';
  context.fillRect(0, 0, dimensions.width, dimensions.height);
  context.fillStyle = '#000';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  let y = topMargin;
  if (includeBrand) {
    context.font = `700 ${brand.fontSize}px Arial, sans-serif`;
    context.fillText(brand.text, centerX, y + brand.height / 2);
    y += brand.height + gap;
  }
  context.font = `700 ${name.fontSize}px Arial, sans-serif`;
  name.lines.forEach((line, index) => {
    context.fillText(line, centerX, y + (index * name.lineHeight) + (name.lineHeight / 2));
  });
  y += nameHeight + nameBarcodeGap;

  const barcodeY = y;
  let moduleIndex = 0;
  while (moduleIndex < barcode.modules.length) {
    const isBar = barcode.modules[moduleIndex];
    const start = moduleIndex;
    while (moduleIndex + 1 < barcode.modules.length && barcode.modules[moduleIndex + 1] === isBar) moduleIndex += 1;
    if (isBar) context.fillRect(barcode.leftGap + (start * barcode.moduleWidth), barcodeY, (moduleIndex - start + 1) * barcode.moduleWidth, barcodeHeight);
    moduleIndex += 1;
  }
  y += barcodeHeight + barsNumberGap;

  context.font = `600 ${numberFontSize}px Arial, sans-serif`;
  context.fillText(String(label.barcode), centerX, y + numberHeight / 2);
  y += numberHeight + gap;

  let priceY = null;
  if (price) {
    priceY = y;
    const priceCenterY = y + price.height / 2;
    if (price.originalText) {
      const rowLeft = centerX - price.width / 2;
      const originalCenterX = rowLeft + price.originalWidth / 2;
      context.font = `600 ${price.originalFontSize}px Arial, sans-serif`;
      context.fillText(price.originalText, originalCenterX, priceCenterY);
      context.fillRect(rowLeft, priceCenterY - 1, price.originalWidth, 2);
      context.font = `700 ${price.currentFontSize}px Arial, sans-serif`;
      context.fillText(price.currentText, rowLeft + price.originalWidth + 14 + price.currentWidth / 2, priceCenterY);
    } else {
      context.font = `700 ${price.currentFontSize}px Arial, sans-serif`;
      context.fillText(price.currentText, centerX, priceCenterY);
    }
  }
  return {
    barcode,
    contentHeight: adjustedContentHeight,
    topMargin,
    bottomMargin,
    gap,
    nameBarcodeGap,
    barsNumberGap,
    includeBrand,
    barcodeY,
    barcodeHeight,
    priceY,
    price,
  };
}

module.exports = { drawLabel, getCenteredLabelBarcodeLayout, getLabelDimensions };
