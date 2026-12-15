const { formatLineQuantity } = require('./stock-units.cjs');
const { paymentMethodLabel } = require('./pos-screen-utils.cjs');
const { getCode39Runs } = require('./code39.cjs');

const PAPER_WIDTHS = { '58mm': 384, '80mm': 576 };
const NATIVE_COLUMNS = { '58mm': 32, '80mm': 48 };
const ESC = 0x1b;
const GS = 0x1d;

function money(value) {
  return (Math.round((Number(value) + Number.EPSILON) * 100) / 100).toFixed(2);
}

function containsNonAscii(value) {
  return /[^\x00-\x7f]/.test(String(value || ''));
}

function wrapText(value, columns) {
  const text = String(value || '');
  if (!text) return [''];
  const words = text.trim().split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= columns) {
      line = next;
      return;
    }
    if (line) lines.push(line);
    if (word.length <= columns) {
      line = word;
      return;
    }
    for (let index = 0; index < word.length; index += columns) {
      const chunk = word.slice(index, index + columns);
      if (chunk.length === columns) lines.push(chunk);
      else line = chunk;
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function right(value, width) {
  const text = String(value || '');
  return text.length >= width ? text.slice(-width) : ' '.repeat(width - text.length) + text;
}

function center(value, width) {
  const text = String(value || '');
  const left = Math.max(0, Math.floor((width - text.length) / 2));
  return ' '.repeat(left) + text;
}

function encodeRasterBands(width, height, rgba, threshold = 155) {
  const bytesPerRow = Math.ceil(width / 8);
  const output = [];
  for (let bandY = 0; bandY < height; bandY += 128) {
    const bandHeight = Math.min(128, height - bandY);
    output.push(GS, 0x76, 0x30, 0x00,
      bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
      bandHeight & 0xff, (bandHeight >> 8) & 0xff);
    for (let row = bandY; row < bandY + bandHeight; row += 1) {
      for (let byteColumn = 0; byteColumn < bytesPerRow; byteColumn += 1) {
        let packed = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteColumn * 8 + bit;
          if (x >= width) continue;
          const pixel = (row * width + x) * 4;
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

function textBytes(value) {
  return Uint8Array.from([...String(value)].map((char) => char.charCodeAt(0) & 0xff));
}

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

function nativeCommand(commands, paperWidth) {
  const x = paperWidth === '58mm' ? 96 : 0;
  const printableWidth = paperWidth === '58mm' ? 384 : 576;
  return concat([
    Uint8Array.of(ESC, 0x40, ESC, 0x74, 16),
    Uint8Array.of(GS, 0x4c, x & 0xff, (x >> 8) & 0xff,
      GS, 0x57, printableWidth & 0xff, (printableWidth >> 8) & 0xff),
    x ? Uint8Array.of(ESC, 0x24, x & 0xff, (x >> 8) & 0xff) : Uint8Array.of(),
    ...commands,
  ]);
}

function addNativeLine(commands, text, align = 'left', bold = false, double = false) {
  commands.push(Uint8Array.of(ESC, 0x21, 0x00, ESC, 0x45, bold ? 0x01 : 0x00,
    ESC, 0x61, align === 'center' ? 0x01 : align === 'right' ? 0x02 : 0x00,
    GS, 0x21, double ? 0x11 : 0x00));
  commands.push(textBytes(text), Uint8Array.of(0x0a));
}

function rasterText(text, width, createCanvas, align = 'left') {
  const height = 24;
  const canvas = createCanvas(width, height);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.textBaseline = 'top';
  context.textAlign = align;
  context.font = '700 24px Arial, sans-serif';
  const x = align === 'center' ? width / 2 : align === 'right' ? width - 4 : 4;
  context.fillText(text, x, 0, width - 8);
  const image = context.getImageData(0, 0, width, height);
  return encodeRasterBands(width, height, image.data, 155);
}

function rasterBandCommands(bytes) {
  return bytes;
}

function code128Fits(value, width) {
  const modules = (String(value || '').length * 11) + 35;
  return (modules * 2) + 16 <= width;
}

function addNativeBarcode(commands, value) {
  const data = Uint8Array.from([...String(value || '')].map((char) => char.charCodeAt(0)));
  commands.push(Uint8Array.of(GS, 0x77, 0x02, GS, 0x68, 0x50, GS, 0x6b, 0x49, data.length), data, Uint8Array.of(0x0a));
}

function rasterBarcode(value, width, createCanvas) {
  try {
    const runs = getCode39Runs(value);
    const moduleWidth = 2;
    const totalModules = runs.reduce((sum, run) => sum + run.width, 0);
    const canvas = createCanvas(width, 60);
    canvas.width = width;
    canvas.height = 60;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, 60);
    context.fillStyle = '#000';
    let x = Math.floor((width - totalModules * moduleWidth) / 2);
    runs.forEach((run) => {
      if (run.bar) context.fillRect(x, 0, run.width * moduleWidth, 60);
      x += run.width * moduleWidth;
    });
    const image = context.getImageData(0, 0, width, 60);
    return encodeRasterBands(width, 60, image.data, 155);
  } catch {
    return null;
  }
}

function tableColumns(columns, paperWidth) {
  if (paperWidth === '58mm') return { item: 12, qty: 6, price: 6, total: 8 };
  return { item: 24, qty: 6, price: 8, total: 10 };
}

function buildReceiptEscPos(receipt, paperWidth, createCanvas, logo = null) {
  const width = PAPER_WIDTHS[paperWidth];
  if (!width) throw new Error('Receipt width must be 58mm or 80mm.');
  if (typeof createCanvas !== 'function') throw new Error('A canvas factory is required to render receipt raster lines.');

  const receiptValue = receipt || {};
  const columns = NATIVE_COLUMNS[paperWidth];
  const commands = [];
  const addLine = (text, align = 'left', bold = true, double = false) => addNativeLine(commands, text, align, bold, double);

  if (logo?.width && logo?.height && logo?.rgba) {
    const logoWidth = Math.min(320, logo.width);
    const logoHeight = Math.max(1, Math.round(logo.height * logoWidth / logo.width));
    if (logoWidth !== logo.width || logoHeight !== logo.height) {
      throw new Error('Receipt logo must be prepared to an exact printer width.');
    }
    const logoOffset = paperWidth === '58mm'
      ? 96 + Math.floor((384 - logoWidth) / 2)
      : Math.floor((576 - logoWidth) / 2);
    commands.push(Uint8Array.of(ESC, 0x24, logoOffset & 0xff, (logoOffset >> 8) & 0xff));
    commands.push(rasterBandCommands(encodeRasterBands(logoWidth, logoHeight, logo.rgba, 155)));
    commands.push(Uint8Array.of(0x0a));
  }
  addLine('PureBazar', 'center', true, true);
  addLine(new Date(receiptValue.soldAt || Date.now()).toLocaleString(), 'center');
  addLine(`Invoice: ${receiptValue.orderNumber || ''}`, 'center', true, true);
  if (receiptValue.isReprint) addLine('COPY - Reprint', 'center', true);
  addLine('-'.repeat(columns));

  const widths = tableColumns(columns, paperWidth);
  const header = `${'Item'.padEnd(widths.item)}${right('Qty', widths.qty)}${right('Price', widths.price)}${right('Total', widths.total)}`;
  addLine(header, 'left', true);

  for (const line of receiptValue.lines || []) {
    const name = String(line.productName || '');
    const qty = formatLineQuantity(line);
    const price = money(line.mrp);
    const total = money(line.total);
    const nameLines = wrapText(name, widths.item);
    nameLines.forEach((nameLine, index) => {
      const text = index === 0
        ? `${nameLine.padEnd(widths.item)}${right(qty, widths.qty)}${right(price, widths.price)}${right(total, widths.total)}`
        : nameLine.padEnd(columns);
      if (containsNonAscii(text)) {
        commands.push(rasterText(text, width, createCanvas));
      } else {
        addLine(text);
      }
    });
    [
      ['Item discount', line.itemDiscountAmount, true],
      ['Bill discount', line.billDiscountAmount, true],
      ['Member discount', line.shareholderDiscountAmount, true],
      ['VAT', line.vatAmount, false],
    ].forEach(([label, amount, negative]) => {
      if (Number(amount) > 0) addLine(`${label}: ${negative ? '-' : ''}${money(amount)}`);
    });
  }

  addLine('-'.repeat(columns));
  addLine(`Subtotal${right(money(receiptValue.subtotal), columns - 8)}`, 'right');
  if (Number(receiptValue.otherDiscountAmount) > 0) addLine(`Discount${right(`-${money(receiptValue.otherDiscountAmount)}`, columns - 8)}`, 'right');
  if (Number(receiptValue.shareholderDiscountAmount) > 0) addLine(`Member discount${right(`-${money(receiptValue.shareholderDiscountAmount)}`, columns - 14)}`, 'right');
  if (Number(receiptValue.vatAmount) > 0) addLine(`VAT${right(money(receiptValue.vatAmount), columns - 3)}`, 'right');
  addLine(`TOTAL (BDT)${right(money(receiptValue.grandTotal), columns - 12)}`, 'right', true, true);
  for (const payment of receiptValue.payments || []) {
    addLine(`${paymentMethodLabel(payment.method)}${right(money(payment.amount), columns - paymentMethodLabel(payment.method).length)}`, 'right');
  }
  addLine(String(receiptValue.orderNumber || ''), 'center');
  if (code128Fits(receiptValue.orderNumber, width)) {
    addLine('', 'center');
    addNativeBarcode(commands, receiptValue.orderNumber);
  } else {
    const barcode = rasterBarcode(receiptValue.orderNumber, width, createCanvas);
    if (barcode) commands.push(barcode);
  }
  addLine('Thank you for shopping!', 'center');
  commands.push(Uint8Array.of(0x0a, 0x0a, GS, 0x56, 0x00));

  return { width, height: 0, bytes: nativeCommand(commands, paperWidth) };
}

const buildReceiptEscPosRaster = buildReceiptEscPos;

module.exports = {
  buildReceiptEscPos,
  buildReceiptEscPosRaster,
  encodeRasterBands,
  containsNonAscii,
  wrapText,
};
