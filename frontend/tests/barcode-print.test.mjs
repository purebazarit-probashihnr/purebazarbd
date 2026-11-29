import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { LABEL_SIZES, buildBarcodeLabels, getLabelPageSize } = require('../src/services/barcodeEngine.js');
const page = readFileSync(new URL('../src/app/inventory/barcodes/page.jsx', import.meta.url), 'utf8');
const printCss = readFileSync(new URL('../src/app/inventory/barcode-print.css', import.meta.url), 'utf8');

test('browser label pages match total copies and keep batch order', () => {
  const generated = buildBarcodeLabels([
    { name: 'A', barcode: 'PB-A', price: 10, copies: 10 },
    { name: 'B', barcode: 'PB-B', price: 20, copies: 5 },
  ]);
  const pageBreaks = printCss.match(/\.label-card \{[^}]*break-after: page;/);

  assert.equal(generated.labels.length, 15);
  assert.deepEqual(generated.labels.slice(0, 10).map((label) => label.name), Array(10).fill('A'));
  assert.deepEqual(generated.labels.slice(10).map((label) => label.name), Array(5).fill('B'));
  assert.ok(pageBreaks, 'each label card starts its own print page');
  assert.match(printCss, /\.label-card:last-child \{ break-after: auto; page-break-after: auto; \}/);
  assert.match(page, /Sending \$\{generated\.labels\.length\} labels/);
});

test('browser page size matches the selected 38x25 and 32x18 labels', () => {
  assert.equal(LABEL_SIZES['38x25'].label, '38mm x 25mm');
  assert.equal(LABEL_SIZES['32x18'].label, '32mm x 18mm');
  assert.match(page, /Object\.values\(LABEL_SIZES\)\.map/);
  assert.equal(getLabelPageSize('38x25'), '38mm 25mm');
  assert.equal(getLabelPageSize('32x18'), '32mm 18mm');
  assert.match(printCss, /@page label-38x25 \{ size: 38mm 25mm; margin: 0; \}/);
  assert.match(printCss, /#label-print-preview\.label-size-38x25 \.label-card \{ height: 25mm; width: 38mm; \}/);
  assert.match(printCss, /writing-mode: horizontal-tb/);
  assert.match(page, /Set Orientation to Landscape and Paper to 38 x 25 mm/);
});
