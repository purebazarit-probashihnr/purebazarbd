import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const printCss = readFileSync(new URL('../src/components/pos/xprinter-print.css', import.meta.url), 'utf8');
const invoice = readFileSync(new URL('../src/components/pos/invoice-modal.jsx', import.meta.url), 'utf8');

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
  assert.match(invoice, /<div>Invoice: \{receipt\.orderNumber\}<\/div>/);
  assert.match(invoice, /<OrderBarcode value=\{receipt\.orderNumber\} \/>/);
  assert.match(invoice, /useState\('80mm'\)/);
});

test('receipt browser print uses black bold 80 mm and pixelated exact images', () => {
  assert.match(printCss, /@page \{ size: 80mm auto; margin: 0; \}/);
  assert.match(printCss, /width: 72mm;/);
  assert.match(printCss, /font-size: 12pt; font-weight: 600; line-height: 1\.25;/);
  assert.match(printCss, /image-rendering: pixelated;/);
  assert.match(printCss, /color: #000 !important;[^}]*opacity: 1 !important;/);
  assert.match(invoice, /prepareReceiptLogo/);
  assert.match(invoice, /canvas\.width = totalModules \* moduleWidth/);
});
