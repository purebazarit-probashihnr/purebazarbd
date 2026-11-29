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

test('receipt browser print hides other page content and defaults to 80mm', () => {
  assert.match(printCss, /body\[data-print-mode\^='receipt-'\] > :not\(\.modal-backdrop\) \{ display: none !important; \}/);
  assert.match(printCss, /body\[data-print-mode\^='receipt-'\] \* \{ visibility: hidden !important; \}/);
  assert.match(printCss, /#pos-print-area, #pos-print-area \* \{ visibility: visible !important; \}/);
  assert.match(invoice, /useState\('80mm'\)/);
});
