const BRAND_NAME = 'PureBazar';

const EAN_LEFT = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const EAN_LEFT_G = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const EAN_RIGHT = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function isValidEan13(value) {
  if (!/^\d{13}$/.test(String(value || ''))) return false;
  const digits = String(value).split('').map(Number);
  const sum = digits.slice(0, 12).reduce((total, digit, index) => (
    total + digit * (index % 2 === 0 ? 1 : 3)
  ), 0);
  return (10 - (sum % 10)) % 10 === digits[12];
}

function isValidEan8(value) {
  const text = String(value || '');
  if (!/^\d{8}$/.test(text)) return false;
  const digits = [...text].map(Number);
  const sum = digits.slice(0, 7).reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === digits[7];
}

function isValidUpcA(value) {
  const text = String(value || '');
  if (!/^\d{12}$/.test(text)) return false;
  const digits = [...text].map(Number);
  const sum = digits.slice(0, 11).reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === digits[11];
}

function isValidRetailBarcode(value) {
  return isValidEan13(value) || isValidEan8(value) || isValidUpcA(value);
}

function retailBarcodeWarning(value) {
  const text = String(value || '').trim();
  if (!text || text.startsWith('PB')) return '';
  const warnings = [];
  if (text.startsWith('29')) {
    warnings.push('This code starts with 29, a range reserved for in-store codes; check that it is the manufacturer\'s code');
  }
  if (/^\d{8}$/.test(text) && !isValidEan8(text)) warnings.push('EAN-8 check digit is invalid.');
  if (/^\d{12}$/.test(text) && !isValidUpcA(text)) warnings.push('UPC-A check digit is invalid.');
  if (/^\d{13}$/.test(text) && !isValidEan13(text)) warnings.push('EAN-13 check digit is invalid.');
  return warnings.join(' ');
}

function findInternalBarcodeConflict(products, productGroupId, productId) {
  return (products || []).find((product) => {
    if (product.id === productId) return false;
    const internal = product.barcodeSource === 'internal'
      || (!product.barcodeSource && String(product.barcode || '').startsWith('PB'));
    const existingGroupId = product.productGroupId || product.id;
    return internal && (!productGroupId || existingGroupId !== productGroupId);
  }) || null;
}

function barcodeSourceForEntry(value) {
  return String(value || '').trim() ? 'manufacturer' : 'internal';
}

function getEan8Modules(barcode) {
  if (!isValidEan8(barcode)) throw new Error('A valid EAN-8 barcode is required.');
  const digits = String(barcode).split('').map(Number);
  const left = digits.slice(0, 4).map((digit) => EAN_LEFT[digit]).join('');
  const right = digits.slice(4).map((digit) => EAN_RIGHT[digit]).join('');
  return `101${left}01010${right}101`.split('').map((module) => module === '1');
}

function getBarcodeModules(value) {
  return getCode128Modules(String(value || ''));
}

function getEan13Modules(barcode) {
  if (!isValidEan13(barcode)) throw new Error('A valid EAN-13 barcode is required.');
  const digits = String(barcode).split('').map(Number);
  const parity = EAN_PARITY[digits[0]];
  const middle = digits.slice(1, 7).map((digit, index) => (
    parity[index] === 'L' ? EAN_LEFT[digit] : EAN_LEFT_G[digit]
  )).join('');
  const right = digits.slice(7).map((digit) => EAN_RIGHT[digit]).join('');
  return `101${middle}01010${right}101`.split('').map((module) => module === '1');
}

function getCode128Modules(value) {
  const text = String(value || '');
  if (!text || !/^[\x20-\x7E]+$/.test(text)) {
    throw new Error('Code 128 requires non-empty printable ASCII text.');
  }
  let codes;
  if (/^\d+$/.test(text)) {
    const pairs = text.length - (text.length % 2);
    codes = [105];
    for (let index = 0; index < pairs; index += 2) {
      codes.push(Number(text.slice(index, index + 2)));
    }
    if (pairs !== text.length) {
      codes.push(100, text.charCodeAt(pairs) - 32);
    }
  } else {
    codes = [104, ...Array.from(text, (character) => character.charCodeAt(0) - 32)];
  }
  const checksum = codes.reduce((sum, code, index) => sum + (index ? code * index : code), 0) % 103;
  codes.push(checksum, 106);
  const modules = [];
  codes.forEach((code) => {
    let isBar = true;
    for (const width of CODE128_PATTERNS[code]) {
      for (let index = 0; index < Number(width); index += 1) modules.push(isBar);
      isBar = !isBar;
    }
  });
  return modules;
}

function getBluetoothCode128Modules(value) {
  const text = String(value || '');
  if (!text || !/^[\x20-\x7E]+$/.test(text)) {
    throw new Error('Code 128 requires non-empty printable ASCII text.');
  }
  const codes = [104];
  let codeSet = 'B';
  for (let index = 0; index < text.length;) {
    let digitRun = 0;
    while (/\d/.test(text[index + digitRun] || '') && index + digitRun < text.length) digitRun += 1;
    if (digitRun >= 4) {
      if (digitRun % 2 === 1) {
        if (codeSet === 'C') {
          codes.push(100);
          codeSet = 'B';
        }
        codes.push(text.charCodeAt(index) - 32);
        index += 1;
        digitRun -= 1;
      }
      if (codeSet === 'B') {
        codes.push(99);
        codeSet = 'C';
      }
      for (let pair = 0; pair < digitRun; pair += 2) {
        codes.push(Number(text.slice(index + pair, index + pair + 2)));
      }
      index += digitRun;
      continue;
    }
    if (codeSet === 'C') {
      codes.push(100);
      codeSet = 'B';
    }
    codes.push(text.charCodeAt(index) - 32);
    index += 1;
  }

  const checksum = codes.reduce((sum, code, index) => sum + (index ? code * index : code), 0) % 103;
  codes.push(checksum, 106);
  const modules = [];
  codes.forEach((code) => {
    let isBar = true;
    for (const width of CODE128_PATTERNS[code]) {
      for (let index = 0; index < Number(width); index += 1) modules.push(isBar);
      isBar = !isBar;
    }
  });
  return modules;
}

function getCode128Layout(value) {
  const modules = getCode128Modules(value);
  const quietModules = 8;
  return {
    modules,
    quietModules,
    totalModules: quietModules * 2 + modules.length,
    widthMm: (quietModules * 2 + modules.length) * 0.25,
  };
}

function safeText(value, maxLength = 40) {
  return String(value || '')
    .replace(/[\r\n\t"]/g, ' ')
    .replace(/[^\x20-\x7E]/g, '?')
    .slice(0, maxLength);
}

// Truncates only the product name so the unit suffix always survives the 40-char limit.
// A custom package size/weight tag (e.g. "5 Kg") replaces the plain unit name.
function labelName(name, unitName, sizeTag, maxLength = 40) {
  const tag = safeText(sizeTag).trim();
  const plainUnit = safeText(unitName).trim();
  // A bare quantity such as "5" gets the selected unit appended ("5 Kg"); a tag with its own unit text is kept as typed.
  const unit = tag && /^[\d.,\s/x×-]+$/i.test(tag) && plainUnit ? `${tag} ${plainUnit}` : tag || plainUnit;
  if (!unit) return safeText(name, maxLength);
  const suffix = ` (${unit})`.slice(0, Math.min(20, maxLength));
  return `${safeText(name, Math.max(0, maxLength - suffix.length)).trimEnd()}${suffix}`;
}

function getLabelNameClass(name) {
  return name.length > 40 ? 'label-name label-name-clamp' : 'label-name';
}

function formatPrice(value) {
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0) throw new Error('Each price label needs a valid product price.');
  return (Math.round((price + Number.EPSILON) * 100) / 100).toFixed(2);
}

function normalizeLabels(items, labelType) {
  if (!['barcode', 'price'].includes(labelType)) throw new Error('Label type must be barcode or price.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Select at least one product to print.');
  const labels = [];
  for (const item of items) {
    const barcode = String(item.barcode || '');
    if (!barcode || !/^[\x20-\x7E]+$/.test(barcode)) {
      throw new Error(`Product "${item.name}" has an invalid barcode.`);
    }
    const copies = Number(item.copies ?? 1);
    if (!Number.isInteger(copies) || copies < 1 || copies > 500) {
      throw new Error('Label copies must be a whole number from 1 to 500.');
    }
    const unitName = String(item.unitName || '').trim();
    const price = labelType === 'price' ? formatPrice(item.price ?? item.mrp) : '';
    const hasOriginal = labelType === 'price' && item.originalPrice !== undefined && item.originalPrice !== null && item.originalPrice !== '';
    const originalPrice = hasOriginal ? formatPrice(item.originalPrice) : '';
    if (hasOriginal && Number(originalPrice) <= Number(price)) {
      throw new Error(`Original price for "${item.name}" must be higher than the selling price.`);
    }
    const label = {
      name: labelName(item.name, unitName, item.packageTag),
      displayName: labelName(item.name, unitName, item.packageTag, Infinity),
      barcode,
      price,
      originalPrice,
    };
    for (let copy = 0; copy < copies; copy += 1) labels.push(label);
  }
  return labels;
}

// Dimensions in mm; layout values are printer dots at 203 dpi (8 dots/mm).
const LABEL_SIZES = {
  '50x30': { key: '50x30', label: '50mm x 30mm', width: 50, height: 30, x: 20, brandY: 6, nameY: 36, barY: 62, barH: 60, origY: 160, priceY: 180, priceX: 20 },
  '38x25': { key: '38x25', label: '38mm x 25mm', width: 38, height: 25, x: 8, brandY: 4, nameY: 24, barY: 46, barH: 50, origY: 126, priceY: 150, priceX: 8 },
  '32x18': { key: '32x18', label: '32mm x 18mm', width: 32, height: 18, x: 6, brandY: 2, nameY: 18, barY: 34, barH: 32, origY: 108, priceY: 108, priceX: 130 },
};
const DEFAULT_LABEL_SIZE = '50x30';

function getLabelSize(sizeKey) {
  const size = LABEL_SIZES[sizeKey || DEFAULT_LABEL_SIZE];
  if (!size) throw new Error('Unsupported label size.');
  return size;
}

function getLabelLayout(sizeKey, xOffsetMm = 0) {
  const size = getLabelSize(sizeKey);
  const widthDots = size.width * 8;
  const horizontalOffsetDots = Math.max(-160, Math.min(160, Math.round(Number(xOffsetMm || 0) * 8)));
  const centerX = (widthDots / 2) + horizontalOffsetDots;
  return {
    size,
    widthDots,
    horizontalOffsetDots,
    brand: { x: centerX, y: size.brandY },
    name: { x: centerX, y: size.nameY, widthDots: widthDots - 16 },
    barcode: { x: centerX, y: size.barY, heightDots: size.barH },
    originalPrice: { x: centerX, y: size.origY },
    price: { x: centerX, y: size.priceY },
  };
}

function getLabelPageSize(sizeKey) {
  const { width, height } = getLabelSize(sizeKey);
  return `${width}mm ${height}mm`;
}

function wrapTsplName(value, columns) {
  const words = safeText(value).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= columns) {
      line = next;
    } else {
      if (line) lines.push(line);
      line = word.length <= columns ? word : word.slice(0, columns);
    }
  });
  if (line) lines.push(line);
  const visible = lines.slice(0, 2);
  if (lines.length > 2) visible[1] = `${visible[1].replace(/[.]+$/, '')}...`;
  return visible.length ? visible : [''];
}

function buildTspl(labels, size, xOffsetMm = 0) {
  const layout = getLabelLayout(size.key, xOffsetMm);
  const nameColumns = size.key === '32x18' ? 16 : size.key === '38x25' ? 20 : 24;
  return labels.map(({ name, barcode, price, originalPrice }) => {
    const nameLines = wrapTsplName(name, nameColumns);
    const barcodeLayout = getCode128Layout(barcode);
    const symbolWidthDots = barcodeLayout.totalModules * 2;
    const barBoxX = Math.round(layout.barcode.x - (symbolWidthDots / 2));
    const barStartDots = barBoxX + (barcodeLayout.quietModules * 2);
    const textX = (text, scale = 1) => Math.max(0, Math.round(layout.name.x - (Array.from(text).length * 8 * scale / 2)));
    return [
      `SIZE ${size.width} mm,${size.height} mm`,
      'GAP 2 mm,0 mm',
      'CLS',
      `TEXT ${textX(BRAND_NAME, size.key === '50x30' ? 2 : 1)},${layout.brand.y},"${size.key === '50x30' ? '3' : '0'}",0,1,1,"${BRAND_NAME}"`,
      ...nameLines.map((line, index) => (
        `TEXT ${textX(line)},${layout.name.y + (index * (size.key === '32x18' ? 14 : 16))},"0",0,1,1,"${line}"`
      )),
      `BARCODE ${barStartDots},${layout.barcode.y},"128",${layout.barcode.heightDots},1,0,2,2,"${barcode}"`,
      ...(originalPrice ? [
        `TEXT ${textX(`BDT ${originalPrice}`)},${layout.originalPrice.y},"0",0,1,1,"BDT ${originalPrice}"`,
        `BAR ${textX(`BDT ${originalPrice}`)},${layout.originalPrice.y + 8},${Array.from(`BDT ${originalPrice}`).length * 8},2`,
      ] : []),
      ...(price ? [`TEXT ${textX(`BDT ${price}`)},${layout.price.y},"0",0,1,1,"BDT ${price}"`] : []),
      'PRINT 1',
    ].join('\r\n');
  }).join('\r\n');
}

function buildTsplBytes(items, labelType = 'price', sizeKey = DEFAULT_LABEL_SIZE, xOffsetMm = 0) {
  const size = getLabelSize(sizeKey);
  if (!Array.isArray(items) || items.length === 0) throw new Error('Select at least one product to print.');
  const layout = getLabelLayout(sizeKey, xOffsetMm);
  const nameColumns = sizeKey === '32x18' ? 16 : sizeKey === '38x25' ? 20 : 24;
  const jobs = items.map((item) => {
    const [label] = normalizeLabels([item], labelType);
    const copies = Number(item.copies ?? 1);
    const nameLines = wrapTsplName(label.name, nameColumns);
    const barcodeLayout = getCode128Layout(label.barcode);
    const symbolWidthDots = barcodeLayout.totalModules * 2;
    const barBoxX = Math.round(layout.barcode.x - (symbolWidthDots / 2));
    const barStartDots = barBoxX + (barcodeLayout.quietModules * 2);
    const textX = (text, scale = 1) => {
      const widthDots = Array.from(text).length * 8 * scale;
      return Math.max(0, Math.round(layout.name.x - (widthDots / 2)));
    };
    return [
      `SIZE ${size.width} mm,${size.height} mm`,
      'GAP 2 mm,0 mm',
      'DIRECTION 1',
      'CLS',
      `BARCODE ${barStartDots},${layout.barcode.y},"128",${layout.barcode.heightDots},1,0,2,2,"${label.barcode}"`,
      `TEXT ${textX(BRAND_NAME, size.key === '50x30' ? 2 : 1)},${layout.brand.y},"${size.key === '50x30' ? '3' : '0'}",0,1,1,"${BRAND_NAME}"`,
      ...nameLines.map((line, index) => (
        `TEXT ${textX(line)},${layout.name.y + (index * (sizeKey === '32x18' ? 14 : 16))},"0",0,1,1,"${line}"`
      )),
      ...(label.originalPrice ? [
        `TEXT ${textX(`BDT ${label.originalPrice}`)},${layout.originalPrice.y},"0",0,1,1,"BDT ${label.originalPrice}"`,
        `BAR ${textX(`BDT ${label.originalPrice}`)},${layout.originalPrice.y + 8},${Array.from(`BDT ${label.originalPrice}`).length * 8},2`,
      ] : []),
      ...(label.price ? [`TEXT ${textX(`BDT ${label.price}`)},${layout.price.y},"0",0,1,1,"BDT ${label.price}"`] : []),
      `PRINT ${copies},1`,
    ].join('\r\n');
  });
  return new TextEncoder().encode(jobs.join('\r\n'));
}

function buildEscPos(labels) {
  const output = [0x1b, 0x40];
  const encoder = new TextEncoder();
  const appendText = (text) => output.push(...encoder.encode(text));
  labels.forEach(({ name, barcode, price, originalPrice }, index) => {
    output.push(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01);
    appendText(`${BRAND_NAME}\n`);
    appendText(`${name}\n`);
    output.push(0x1b, 0x45, 0x00);
    if (originalPrice) {
      output.push(0x1b, 0x2d, 0x01);
      appendText(`BDT ${originalPrice}`);
      output.push(0x1b, 0x2d, 0x00);
      appendText('\n');
    }
    if (price) appendText(`BDT ${price}\n`);
    output.push(0x1d, 0x48, 0x02, 0x1d, 0x77, 0x02, 0x1d, 0x68, 0x50);
    output.push(0x1d, 0x6b, 0x49, 0x42, ...encoder.encode(barcode), 0x00);
    output.push(0x0a, 0x0a);
    if (index === labels.length - 1) output.push(0x1d, 0x56, 0x00);
  });
  return new Uint8Array(output);
}

function buildBarcodeLabels(items, labelType = 'price', sizeKey = DEFAULT_LABEL_SIZE, xOffsetMm = 0) {
  const size = getLabelSize(sizeKey);
  const labels = normalizeLabels(items, labelType);
  return { labels, size, tspl: buildTspl(labels, size, xOffsetMm), escPos: buildEscPos(labels) };
}

module.exports = {
  BRAND_NAME,
  DEFAULT_LABEL_SIZE,
  LABEL_SIZES,
  buildBarcodeLabels,
  buildTsplBytes,
  getLabelNameClass,
  getLabelPageSize,
  getLabelSize,
  getLabelLayout,
  barcodeSourceForEntry,
  getCode128Modules,
  getBluetoothCode128Modules,
  getCode128Layout,
  getBarcodeModules,
  getEan8Modules,
  getEan13Modules,
  findInternalBarcodeConflict,
  isValidEan8,
  isValidEan13,
  isValidRetailBarcode,
  isValidUpcA,
  retailBarcodeWarning,
};
