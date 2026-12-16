const { getCode128Modules } = require('./barcodeEngine');

const FONT_STACK = '"Inter", "Noto Sans Bengali", Arial, sans-serif';

function applyBaseStyle(element, style = {}) {
  Object.assign(element.style, {
    boxSizing: 'border-box',
    color: '#000000',
    fontFamily: FONT_STACK,
    lineHeight: '1.35',
    opacity: '1',
    ...style,
  });
  return element;
}

function createText(documentRef, text, style, className = '') {
  const element = documentRef.createElement('div');
  element.textContent = text;
  if (className) element.className = className;
  return applyBaseStyle(element, style);
}

function createSeparator(documentRef) {
  const separator = documentRef.createElement('div');
  separator.className = 'bluetooth-receipt-separator';
  separator.setAttribute('aria-hidden', 'true');
  return applyBaseStyle(separator, {
    backgroundColor: '#000000',
    display: 'block',
    height: '2px',
    margin: '10px 0',
    width: '100%',
  });
}

function createRow(documentRef, label, value, options = {}) {
  const row = documentRef.createElement('div');
  row.className = options.className || 'bluetooth-receipt-row';
  row.setAttribute('data-bt-text-row', '');
  applyBaseStyle(row, {
    alignItems: options.alignItems || 'baseline',
    columnGap: '16px',
    display: 'flex',
    fontSize: `${options.fontSize || 24}px`,
    fontWeight: String(options.fontWeight || 600),
    justifyContent: 'space-between',
    width: '100%',
    ...(options.marginTop ? { marginTop: `${options.marginTop}px` } : {}),
  });
  const left = createText(documentRef, label, {
    flex: '1 1 auto',
    minWidth: '0',
    overflowWrap: 'anywhere',
    ...(options.labelStyle || {}),
  });
  left.setAttribute('data-bt-row-part', 'label');
  const right = createText(documentRef, value, {
    flex: '0 0 auto',
    textAlign: 'right',
    whiteSpace: 'nowrap',
    ...(options.valueStyle || {}),
  });
  right.setAttribute('data-bt-row-part', 'value');
  row.append(left, right);
  return row;
}

function getBluetoothBarcodeLayout(value) {
  const modules = getCode128Modules(value);
  let moduleWidth = 2;
  if ((modules.length * moduleWidth) + 40 > 536) moduleWidth = 1;
  return {
    modules,
    moduleWidth,
    quietZone: 20,
    width: (modules.length * moduleWidth) + 40,
    height: 64,
  };
}

function createBarcode(documentRef, value) {
  const layout = getBluetoothBarcodeLayout(value);
  const canvas = documentRef.createElement('canvas');
  canvas.className = 'bluetooth-receipt-barcode';
  canvas.setAttribute('data-bt-barcode', '');
  canvas.setAttribute('aria-label', `Code 128 barcode ${value}`);
  canvas.width = layout.width;
  canvas.height = layout.height;
  applyBaseStyle(canvas, {
    display: 'block',
    height: `${layout.height}px`,
    margin: '0 auto',
    width: `${layout.width}px`,
  });
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable for the receipt barcode.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000000';
  layout.modules.forEach((isBar, index) => {
    if (isBar) {
      context.fillRect(
        layout.quietZone + (index * layout.moduleWidth),
        0,
        layout.moduleWidth,
        layout.height,
      );
    }
  });
  return canvas;
}

function buildBluetoothReceiptLayout(root, contentWidth, printBarcode = true) {
  const documentRef = root.ownerDocument;
  const originalHeader = root.querySelector('.receipt-center');
  const originalInvoice = root.querySelector('.receipt-invoice');
  const originalTable = root.querySelector('.receipt-table');
  const originalRows = Array.from(root.children).filter((child) => child.classList.contains('receipt-row'));
  const originalLogo = originalHeader?.querySelector('.receipt-logo-img');
  const originalTitle = originalHeader?.querySelector('.receipt-title');
  const originalReprint = originalHeader?.querySelector('.receipt-reprint');
  const dateLine = originalInvoice?.previousElementSibling;
  const invoiceNumber = (originalInvoice?.textContent || '').replace(/^Invoice:\s*/, '').trim();
  const itemRows = Array.from(originalTable?.querySelectorAll('tbody tr') || []);
  const grandIndex = originalRows.findIndex((row) => row.classList.contains('receipt-grand'));
  const originalGrand = grandIndex >= 0 ? originalRows[grandIndex] : null;
  const subtotalRows = originalGrand ? originalRows.slice(0, grandIndex) : originalRows;
  const paymentRows = originalGrand ? originalRows.slice(grandIndex + 1) : [];

  root.className = 'bluetooth-receipt-layout';
  root.removeAttribute('data-bluetooth-receipt');
  root.replaceChildren();
  applyBaseStyle(root, {
    backgroundColor: '#ffffff',
    display: 'block',
    fontSize: '24px',
    fontWeight: '600',
    lineHeight: '1.35',
    padding: '0 8px',
    width: `${contentWidth}px`,
  });

  const header = documentRef.createElement('div');
  header.className = 'bluetooth-receipt-header';
  header.setAttribute('data-bt-header', '');
  applyBaseStyle(header, { textAlign: 'center', width: '100%' });
  if (originalLogo) {
    const logo = originalLogo.cloneNode(true);
    applyBaseStyle(logo, {
      display: 'block',
      height: 'auto',
      margin: '0 auto',
      maxHeight: '80px',
      maxWidth: '100%',
      objectFit: 'contain',
      width: 'auto',
    });
    header.appendChild(logo);
  }
  header.append(
    createText(documentRef, originalTitle?.textContent?.trim() || 'PureBazar', {
      fontSize: '32px',
      fontWeight: '700',
      overflowWrap: 'anywhere',
      textAlign: 'center',
    }, 'bluetooth-receipt-shop-name'),
    createText(documentRef, dateLine?.textContent?.trim() || '', {
      fontSize: '22px',
      fontWeight: '600',
      textAlign: 'center',
    }, 'bluetooth-receipt-date'),
    createText(documentRef, `Invoice: ${invoiceNumber}`, {
      fontSize: '20px',
      fontWeight: '700',
      overflowWrap: 'anywhere',
      textAlign: 'center',
    }, 'bluetooth-receipt-invoice'),
  );
  if (originalReprint) {
    header.appendChild(createText(documentRef, originalReprint.textContent.trim(), {
      fontSize: '22px',
      fontWeight: '700',
      textAlign: 'center',
    }, 'bluetooth-receipt-reprint'));
  }
  root.append(header, createSeparator(documentRef));

  const items = documentRef.createElement('div');
  items.className = 'bluetooth-receipt-items';
  items.setAttribute('data-bt-items', '');
  itemRows.forEach((itemRow) => {
    const cells = Array.from(itemRow.querySelectorAll('td'));
    if (cells.length < 4) return;
    const name = Array.from(cells[0].childNodes)
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent)
      .join('')
      .trim();
    const item = documentRef.createElement('div');
    item.className = 'bluetooth-receipt-item';
    item.setAttribute('data-bt-item', '');
    applyBaseStyle(item, { marginBottom: '8px', width: '100%' });
    item.appendChild(createText(documentRef, name, {
      fontSize: '24px',
      fontWeight: '700',
      overflowWrap: 'anywhere',
      textAlign: 'left',
    }, 'bluetooth-receipt-item-name'));
    const detailRow = createRow(
      documentRef,
      `${cells[1].textContent.trim()} x ${cells[2].textContent.trim()}`,
      cells[3].textContent.trim(),
      { fontSize: 24, fontWeight: 700, className: 'bluetooth-receipt-item-row' },
    );
    detailRow.setAttribute('data-bt-item-row', '');
    item.appendChild(detailRow);
    cells[0].querySelectorAll('.receipt-line-detail').forEach((detail) => {
      item.appendChild(createText(documentRef, detail.textContent.trim(), {
        fontSize: '20px',
        fontWeight: '600',
        overflowWrap: 'anywhere',
      }, 'bluetooth-receipt-item-detail'));
    });
    items.appendChild(item);
  });
  root.append(items, createSeparator(documentRef));

  subtotalRows.forEach((row) => {
    const parts = Array.from(row.querySelectorAll('span'));
    if (parts.length >= 2) {
      root.appendChild(createRow(documentRef, parts[0].textContent.trim(), parts[1].textContent.trim()));
    }
  });
  if (originalGrand) {
    const parts = Array.from(originalGrand.querySelectorAll('span'));
    if (parts.length >= 2) {
      root.appendChild(createRow(documentRef, parts[0].textContent.trim(), parts[1].textContent.trim(), {
        className: 'bluetooth-receipt-total',
        fontSize: 24,
        fontWeight: 700,
        labelStyle: { whiteSpace: 'nowrap' },
        valueStyle: { fontSize: '36px', fontWeight: '700' },
      }));
    }
  }
  paymentRows.forEach((row, index) => {
    const parts = Array.from(row.querySelectorAll('span'));
    if (parts.length >= 2) {
      root.appendChild(createRow(documentRef, parts[0].textContent.trim(), parts[1].textContent.trim(), {
        className: 'bluetooth-receipt-payment',
        fontSize: 24,
        fontWeight: 600,
        marginTop: index === 0 ? 10 : 0,
      }));
    }
  });

  if (printBarcode) {
    const barcode = documentRef.createElement('div');
    barcode.className = 'bluetooth-receipt-barcode-wrap';
    barcode.setAttribute('data-bt-barcode-wrap', '');
    applyBaseStyle(barcode, { margin: '16px 0 8px', textAlign: 'center', width: '100%' });
    barcode.append(
      createBarcode(documentRef, invoiceNumber),
      createText(documentRef, invoiceNumber, {
        fontSize: '18px',
        fontWeight: '700',
        overflowWrap: 'anywhere',
        textAlign: 'center',
      }, 'bluetooth-receipt-barcode-number'),
    );
    root.appendChild(barcode);
  }
  root.appendChild(createText(documentRef, 'Thank you for shopping!', {
    fontSize: '22px',
    fontWeight: '700',
    marginTop: '8px',
    textAlign: 'center',
  }, 'bluetooth-receipt-footer'));
  return root;
}

module.exports = { buildBluetoothReceiptLayout, getBluetoothBarcodeLayout };
