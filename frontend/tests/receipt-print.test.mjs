import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { buildReceiptEscPos } = require('../src/services/receipt-escpos.cjs');

const printCss = readFileSync(new URL('../src/components/pos/xprinter-print.css', import.meta.url), 'utf8');
const invoice = readFileSync(new URL('../src/components/pos/invoice-modal.jsx', import.meta.url), 'utf8');
const bluetoothButton = readFileSync(new URL('../src/components/common/bluetooth-print-button.jsx', import.meta.url), 'utf8');

test('receipt browser print defines matching width and automatic-height pages', () => {
  assert.match(printCss, /@page receipt-58mm \{ size: 58mm auto; margin: 0; \}/);
  assert.match(printCss, /@page receipt-80mm \{ size: 80mm auto; margin: 0; \}/);
  assert.match(printCss, /body\[data-print-mode='receipt-58mm'\] \{ page: receipt-58mm; \}/);
  assert.match(printCss, /body\[data-print-mode='receipt-80mm'\] \{ page: receipt-80mm; \}/);
});

test('receipt browser print isolates a visible body-level receipt container', () => {
  assert.match(printCss, /@media print\s*\{/);
  assert.match(printCss, /body\[data-print-mode\^='receipt-'\] > :not\(#pos-print-area\) \{ display: none !important; \}/);
  assert.match(printCss, /#pos-print-area \{ display: block !important;[^}]*visibility: visible !important; \}/);
  assert.match(printCss, /#pos-print-area, #pos-print-area \* \{ visibility: visible !important; \}/);
  assert.match(invoice, /createPortal\([\s\S]*?<div id="pos-print-area">[\s\S]*?<Receipt receipt=\{receipt\} \/>[\s\S]*?document\.body/);
  assert.match(invoice, /<div className="receipt-invoice">Invoice: \{receipt\.orderNumber\}<\/div>/);
  assert.match(invoice, /<OrderBarcode value=\{receipt\.orderNumber\} \/>/);
  assert.match(invoice, /useState\('80mm'\)/);
});

test('receipt browser print uses black bold 80 mm and pixelated exact images', () => {
  assert.match(printCss, /@page \{ size: 80mm auto; margin: 0; \}/);
  assert.match(printCss, /width: 72mm;/);
  assert.match(printCss, /font-size: 12pt; font-weight: 700; line-height: 1\.25;/);
  assert.match(printCss, /image-rendering: pixelated;/);
  assert.match(printCss, /color: #000 !important;[^}]*opacity: 1 !important;/);
  assert.match(invoice, /prepareReceiptLogo/);
  assert.match(invoice, /canvas\.width = totalModules \* moduleWidth/);
});

test('Bluetooth receipt DOM prints the invoice number as bold 20 px wrapped text', () => {
  assert.match(invoice, /<div className="receipt-invoice">Invoice: \{receipt\.orderNumber\}<\/div>/);
  assert.match(printCss, /\.receipt-invoice \{ font-size: 20px; font-weight: 700;[^}]*overflow-wrap: anywhere;/);
  assert.match(printCss, /\.receipt-sheet \* \{ color: #000 !important; font-weight: 700 !important; \}/);
  assert.doesNotMatch(printCss, /font-weight: 600/);
});

test('Bluetooth receipt separators use isolated 10 px blocks and barcode spacing', () => {
  assert.match(printCss, /\.receipt-separator \{[^}]*margin: 10px 0;/);
  assert.match(printCss, /\.receipt-barcode-wrap \{ margin-top: 10px; \}/);
  assert.match(invoice, /<div className="receipt-separator" aria-hidden="true" \/>/);
});

test('receipt logo uses fetched data URLs and identifies logo load failures', () => {
  const logoSource = readFileSync(new URL('../src/services/receipt-logo.js', import.meta.url), 'utf8');
  assert.match(logoSource, /fetchLogoAsDataUrl/);
  assert.match(logoSource, /Failed to load logo asset/);
  assert.match(logoSource, /readAsDataURL\(blob\)/);
  assert.match(invoice, /logoError/);
  assert.match(invoice, /receipt-logo-error/);
});

test('receipt logo rasterization composites transparent pixels onto white', () => {
  const logoSource = readFileSync(new URL('../src/services/receipt-logo.js', import.meta.url), 'utf8');
  const start = logoSource.indexOf('function cropAndThreshold(');
  const end = logoSource.indexOf('export async function prepareReceiptLogo');
  assert.ok(start >= 0 && end > start, 'receipt rasterizer function is present');

  function makeCanvas(width, height) {
    const canvas = { pixels: new Uint8ClampedArray(width * height * 4) };
    let canvasWidth = width;
    let canvasHeight = height;
    Object.defineProperties(canvas, {
      width: {
        get: () => canvasWidth,
        set: (value) => {
          canvasWidth = value;
          canvas.pixels = new Uint8ClampedArray(canvasWidth * canvasHeight * 4);
        },
      },
      height: {
        get: () => canvasHeight,
        set: (value) => {
          canvasHeight = value;
          canvas.pixels = new Uint8ClampedArray(canvasWidth * canvasHeight * 4);
        },
      },
    });
    canvas.getContext = () => ({
      fillStyle: '#000',
      fillRect(x, y, rectWidth, rectHeight) {
        const color = this.fillStyle === '#fff' ? 255 : 0;
        for (let row = y; row < y + rectHeight; row += 1) {
          for (let column = x; column < x + rectWidth; column += 1) {
            const offset = (row * canvas.width + column) * 4;
            canvas.pixels.set([color, color, color, 255], offset);
          }
        }
      },
      drawImage(image, ...args) {
        const [sourceX, sourceY, sourceWidth, sourceHeight, targetX, targetY, targetWidth, targetHeight] = args.length === 8
          ? args
          : [0, 0, image.width, image.height, args[0], args[1], image.width, image.height];
        for (let y = 0; y < targetHeight; y += 1) {
          for (let x = 0; x < targetWidth; x += 1) {
            const inputX = Math.floor(sourceX + ((x + 0.5) * sourceWidth) / targetWidth);
            const inputY = Math.floor(sourceY + ((y + 0.5) * sourceHeight) / targetHeight);
            const inputOffset = (inputY * image.width + inputX) * 4;
            const outputOffset = ((targetY + y) * canvas.width + targetX + x) * 4;
            const alpha = image.pixels[inputOffset + 3] / 255;
            const destinationAlpha = canvas.pixels[outputOffset + 3] / 255;
            const outputAlpha = alpha + destinationAlpha * (1 - alpha);
            for (let channel = 0; channel < 3; channel += 1) {
              canvas.pixels[outputOffset + channel] = outputAlpha === 0 ? 0 : Math.round(
                (image.pixels[inputOffset + channel] * alpha
                  + canvas.pixels[outputOffset + channel] * destinationAlpha * (1 - alpha))
                  / outputAlpha,
              );
            }
            canvas.pixels[outputOffset + 3] = Math.round(outputAlpha * 255);
          }
        }
      },
      getImageData() {
        return { data: canvas.pixels };
      },
      putImageData(imageData) {
        canvas.pixels.set(imageData.data);
      },
    });
    canvas.toDataURL = () => 'data:image/png;base64,test';
    return canvas;
  }

  const source = {
    width: 3,
    height: 1,
    pixels: new Uint8ClampedArray([
      0, 0, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 255,
    ]),
  };
  const inputCanvas = makeCanvas(source.width, source.height);
  inputCanvas.sourceImage = source;
  const sandbox = { document: { createElement: () => makeCanvas(1, 1) } };
  runInNewContext(
    `${logoSource.slice(start, end)}\nglobalThis.rasterize = cropAndThreshold;`,
    sandbox,
  );
  const rasterize = sandbox.rasterize;
  const result = rasterize(inputCanvas, source.width, source.height, 3);

  assert.deepEqual(Array.from(result.rgba), [
    0, 0, 0, 255,
    255, 255, 255, 255,
    0, 0, 0, 255,
  ]);
});

test('receipt modal renders one primary Print button and keeps only printer settings under details', () => {
  assert.equal((invoice.match(/label="Print"/g) || []).length, 1);
  assert.doesNotMatch(invoice, />\s*<T>\{"Print Receipt"\}<\/T>\s*</);
  assert.match(bluetoothButton, /<summary[^>]*>Printer settings<\/summary>/);
  assert.match(invoice, /buildReceiptEscPosBitmap\(receiptDom,\s*width,\s*settings\)/);
  assert.match(invoice, /Printer must be in Receipt mode/);
});

test('Bluetooth receipt native lines preserve the USB receipt content', () => {
  const receipt = {
    orderNumber: 'POS-LINE',
    soldAt: '2026-12-13T12:00:00.000Z',
    isReprint: true,
    lines: [{ productName: 'Tea', quantity: 2, unit: 'PIECE', mrp: 20, total: 40, vatAmount: 2 }],
    subtotal: 40,
    vatAmount: 2,
    grandTotal: 42,
    payments: [{ method: 'CASH', amount: 42 }],
  };
  const canvas = (width, height) => {
    const canvas = { width, height, getContext: () => ({
      fillStyle: '', textAlign: '', textBaseline: '', font: '',
      fillRect() {}, fillText() {}, getImageData: () => ({ data: new Uint8ClampedArray(width * height * 4) }),
    }) };
    return canvas;
  };
  const decoded = new TextDecoder().decode(buildReceiptEscPos(receipt, '80mm', canvas).bytes);
  for (const line of ['PureBazar', 'Invoice: POS-LINE', 'COPY - Reprint', 'Tea', 'VAT: 2.00', 'Subtotal', 'VAT', 'TOTAL (BDT)', 'Cash', 'Thank you for shopping!']) {
    assert.ok(decoded.includes(line), `missing Bluetooth receipt line: ${line}`);
  }
  assert.match(invoice, /Thank you for shopping!/);
  assert.match(invoice, /TOTAL \(BDT\)/);
  assert.match(invoice, /COPY - Reprint/);
});
