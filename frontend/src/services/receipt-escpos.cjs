const { formatLineQuantity } = require('./stock-units.cjs');
const { paymentMethodLabel } = require('./pos-screen-utils.cjs');

const PAPER_WIDTHS = { '58mm': 384, '80mm': 576 };
const LINE_HEIGHT = 22;
const MARGIN = 8;

function money(value) {
  return (Math.round((Number(value) + Number.EPSILON) * 100) / 100).toFixed(2);
}

function receiptLines(receipt, columns) {
  const lines = [
    { text: 'PureBazar', align: 'center', bold: true },
    { text: new Date(receipt.soldAt || Date.now()).toLocaleString(), align: 'center' },
    { text: `Invoice: ${receipt.orderNumber || ''}`, align: 'center' },
  ];
  if (receipt.isReprint) lines.push({ text: 'COPY - Reprint', align: 'center', bold: true });
  lines.push({ text: '-'.repeat(columns) });
  lines.push({ text: `Item${' '.repeat(Math.max(1, columns - 35))}Qty     Price     Total`, bold: true });

  for (const line of receipt.lines || []) {
    lines.push({ text: String(line.productName || '') });
    lines.push({
      text: `${formatLineQuantity(line)}  ${money(line.mrp)}  ${money(line.total)}`,
      align: 'right',
    });
    [
      ['Item discount', line.itemDiscountAmount, true],
      ['Bill discount', line.billDiscountAmount, true],
      ['Member discount', line.shareholderDiscountAmount, true],
      ['VAT', line.vatAmount, false],
    ].forEach(([label, amount, negative]) => {
      if (Number(amount) > 0) lines.push({ text: `${label}: ${negative ? '-' : ''}${money(amount)}` });
    });
  }

  lines.push({ text: '-'.repeat(columns) });
  lines.push({ text: `Subtotal  ${money(receipt.subtotal)}`, align: 'right' });
  if (Number(receipt.otherDiscountAmount) > 0) {
    lines.push({ text: `Discount  -${money(receipt.otherDiscountAmount)}`, align: 'right' });
  }
  if (Number(receipt.shareholderDiscountAmount) > 0) {
    lines.push({ text: `Member discount  -${money(receipt.shareholderDiscountAmount)}`, align: 'right' });
  }
  if (Number(receipt.vatAmount) > 0) lines.push({ text: `VAT  ${money(receipt.vatAmount)}`, align: 'right' });
  lines.push({ text: `TOTAL (BDT)  ${money(receipt.grandTotal)}`, align: 'right', bold: true });
  (receipt.payments || []).forEach((payment) => {
    lines.push({ text: `${paymentMethodLabel(payment.method)}  ${money(payment.amount)}`, align: 'right' });
  });
  lines.push({ text: String(receipt.orderNumber || ''), align: 'center' });
  lines.push({ text: 'Thank you for shopping!', align: 'center' });
  return lines;
}

function encodeRasterBands(width, height, rgba, threshold = 160) {
  const bytesPerRow = Math.ceil(width / 8);
  const output = [];
  for (let bandY = 0; bandY < height; bandY += 128) {
    const bandHeight = Math.min(128, height - bandY);
    output.push(
      0x1d, 0x76, 0x30, 0x00,
      bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
      bandHeight & 0xff, (bandHeight >> 8) & 0xff,
    );
    for (let row = bandY; row < bandY + bandHeight; row += 1) {
      for (let byteColumn = 0; byteColumn < bytesPerRow; byteColumn += 1) {
        let packed = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteColumn * 8 + bit;
          if (x >= width) continue;
          const pixel = (row * width + x) * 4;
          const luminance = rgba[pixel] * 0.299 + rgba[pixel + 1] * 0.587 + rgba[pixel + 2] * 0.114;
          if (rgba[pixel + 3] > 0 && luminance < threshold) packed |= 0x80 >> bit;
        }
        output.push(packed);
      }
    }
  }
  return new Uint8Array(output);
}

function buildReceiptEscPosRaster(receipt, paperWidth, createCanvas) {
  const width = PAPER_WIDTHS[paperWidth];
  if (!width) throw new Error('Receipt width must be 58mm or 80mm.');
  if (typeof createCanvas !== 'function') throw new Error('A canvas factory is required to render the receipt.');

  const columns = width === 384 ? 48 : 72;
  const lines = receiptLines(receipt || {}, columns);
  const height = MARGIN * 2 + lines.length * LINE_HEIGHT;
  const canvas = createCanvas(width, height);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable.');

  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.textBaseline = 'top';
  lines.forEach((line, index) => {
    context.font = `${line.bold ? 'bold ' : ''}16px 'Courier New', monospace`;
    context.textAlign = line.align || 'left';
    const x = line.align === 'center' ? width / 2 : line.align === 'right' ? width - MARGIN : MARGIN;
    context.fillText(line.text, x, MARGIN + index * LINE_HEIGHT, width - MARGIN * 2);
  });

  const image = context.getImageData(0, 0, width, height);
  return { width, height, bytes: encodeRasterBands(width, height, image.data) };
}

module.exports = { buildReceiptEscPosRaster, encodeRasterBands };
