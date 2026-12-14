import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { LABEL_SIZES, buildBarcodeLabels, getLabelNameClass, getLabelPageSize, getCode128Modules, getCode128Layout } = require('../src/services/barcodeEngine.js');
const page = readFileSync(new URL('../src/app/inventory/barcodes/page.jsx', import.meta.url), 'utf8');
const printCss = readFileSync(new URL('../src/app/inventory/barcode-print.css', import.meta.url), 'utf8');
const globalCss = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');
const barcodeGraphic = readFileSync(new URL('../src/components/inventory/barcode-graphic.jsx', import.meta.url), 'utf8');
const bluetoothButton = readFileSync(new URL('../src/components/common/bluetooth-print-button.jsx', import.meta.url), 'utf8');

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
  assert.equal((page.match(/label="Print"/g) || []).length, 1);
  assert.doesNotMatch(page, /buildBluetoothLabelBytes|Bluetooth X offset|Bluetooth Y offset/);
  assert.match(page, /buildBytes=\{\(\) => buildTsplBytes\(queuedProducts, labelType, sizeKey, Number\(horizontalOffset \|\| 0\)\)\}/);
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

test('long browser label names clamp to two lines without changing label dimensions', () => {
  const longName = 'Organic Herbal Hair Oil (200 ml) with Natural Ingredients';
  const [longLabel] = buildBarcodeLabels([{ name: longName, barcode: 'PB-LONG', price: 250 }]).labels;
  const [shortLabel] = buildBarcodeLabels([{ name: 'Hair Oil', barcode: 'PB-SHORT', price: 250 }]).labels;

  assert.ok(longLabel.displayName.length > 40);
  assert.equal(getLabelNameClass(longLabel.displayName), 'label-name label-name-clamp');
  assert.equal(getLabelNameClass(shortLabel.displayName), 'label-name');
  assert.match(page, /getLabelNameClass\(label\.displayName\)/);
  assert.match(globalCss, /\.label-name-clamp \{[^}]*-webkit-line-clamp: 2;[^}]*line-clamp: 2;/);
  assert.match(printCss, /label-size-38x25 \.label-name \{[^}]*flex: 0 0 5\.2mm;[^}]*height: 5\.2mm;/);
  assert.match(printCss, /label-size-32x18 \.label-name \{[^}]*flex: 0 0 4\.2mm;[^}]*height: 4\.2mm;/);
  assert.match(printCss, /#label-print-preview\.label-size-38x25 \.label-card \{ height: 25mm; width: 38mm; \}/);
  assert.match(printCss, /#label-print-preview\.label-size-32x18 \.label-card \{ height: 18mm; width: 32mm; \}/);
});

test('browser labels support a persisted horizontal offset and readable digits', () => {
  assert.match(page, /Horizontal offset \(mm\)/);
  assert.match(page, /purebazar-label-horizontal-offset-mm/);
  assert.match(page, /--label-offset-x/);
  assert.match(page, /useState\('2'\)/);
  assert.match(printCss, /transform: translateX\(var\(--label-offset-x, 2mm\)\)/);
  assert.match(printCss, /\.barcode-digits \{ font-size: 6pt; \}/);
  assert.match(barcodeGraphic, /className="barcode-digits"/);
  assert.match(barcodeGraphic, /fontSize="6pt"/);
});

test('Code128 labels use exact 0.25 mm modules and at least 2 mm quiet zones', () => {
  for (const barcode of ['4006381333931', 'PB-A', 'PB-0123ABCDE']) {
    const layout = getCode128Layout(barcode);
    assert.equal(layout.quietModules, 8);
    assert.equal(layout.totalModules, layout.quietModules * 2 + layout.modules.length);
    assert.equal(layout.widthMm, layout.totalModules * 0.25);
    assert.ok(layout.widthMm >= 4);
    assert.ok(layout.quietModules * 0.25 >= 2);
    const encodedBarRuns = layout.modules.reduce((count, isBar, index) => (
      count + (isBar && (index === 0 || !layout.modules[index - 1]) ? 1 : 0)
    ), 0);
    assert.ok(encodedBarRuns > 0);
  }
  const numericLayout = getCode128Layout('4006381333931');
  assert.ok(numericLayout.modules.length > 0);
  assert.ok(numericLayout.modules.every((module) => typeof module === 'boolean'));
  assert.match(barcodeGraphic, /shapeRendering="crispEdges"/);
  assert.match(barcodeGraphic, /width=\{`\$\{layout\.widthMm\}mm`\}/);
  assert.match(barcodeGraphic, /height=\{`\$\{heightMm\}mm`\}/);
});
