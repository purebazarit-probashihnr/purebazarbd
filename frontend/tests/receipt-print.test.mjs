import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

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
