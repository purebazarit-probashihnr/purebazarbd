'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { Modal } from '@/components/ui';
import { getCode39Runs } from '@/services/code39.cjs';
import { formatLineQuantity } from '@/services/stock-units.cjs';
import { paymentMethodLabel } from '@/services/pos-screen-utils.cjs';
import { buildReceiptEscPos } from '@/services/receipt-escpos.cjs';
import { prepareReceiptLogo } from '@/services/receipt-logo';
import { T } from '@/i18n/language-provider';
import BluetoothPrintButton from '@/components/common/bluetooth-print-button';
import './xprinter-print.css';

const money = (value) => (Math.round((Number(value) + Number.EPSILON) * 100) / 100).toFixed(2);

function ReceiptLogo() {
  const [logo, setLogo] = useState(null);

  useEffect(() => {
    let active = true;
    const brandSource = '/brand/receipt-logo.png';
    const fallbackSource = window.PUREBAZAR_RECEIPT_LOGO_PATH;
    prepareReceiptLogo(brandSource)
      .then((prepared) => {
        if (active) setLogo(prepared);
      })
      .catch(() => prepareReceiptLogo(fallbackSource)
        .then((prepared) => {
          if (active) setLogo(prepared);
        })
        .catch(() => {
          if (active) setLogo(null);
        }));
    return () => { active = false; };
  }, []);

  if (!logo) return null;
  return <img className="receipt-logo-img" src={logo.dataUrl} alt="PureBazar" />;
}

function OrderBarcode({ value }) {
  const [barcodeUrl, setBarcodeUrl] = useState('');
  useEffect(() => {
    try {
      const runs = getCode39Runs(value);
      const moduleWidth = 2;
      const totalModules = runs.reduce((sum, run) => sum + run.width, 0);
      const canvas = document.createElement('canvas');
      canvas.width = totalModules * moduleWidth;
      canvas.height = 60;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000';
      let x = 0;
      runs.forEach((run) => {
        if (run.bar) context.fillRect(x, 0, run.width * moduleWidth, 60);
        x += run.width * moduleWidth;
      });
      setBarcodeUrl(canvas.toDataURL('image/png'));
    } catch {
      setBarcodeUrl('');
    }
  }, [value]);
  if (!barcodeUrl) return null;
  return <img className="receipt-barcode" src={barcodeUrl} alt={`Order barcode ${value}`} />;
}

function Receipt({ receipt }) {
  const payments = receipt.payments || [];
  return (
    <div className="receipt-sheet">
      <div className="receipt-center">
        <ReceiptLogo />
        <strong className="receipt-title"><T>{"PureBazar"}</T></strong>
        <div>{new Date(receipt.soldAt || Date.now()).toLocaleString()}</div>
        <div>Invoice: {receipt.orderNumber}</div>
        {receipt.isReprint && <strong className="receipt-reprint">COPY - Reprint</strong>}
      </div>
      <hr />
      <table className="receipt-table">
        <thead><tr><th><T>{"Item"}</T></th><th className="r"><T>{"Qty"}</T></th><th className="r"><T>{"Price"}</T></th><th className="r"><T>{"Total"}</T></th></tr></thead>
        <tbody>
          {receipt.lines.map((line, index) => (
            <tr key={`${line.barcode}-${index}`}>
              <td>
                {line.productName}
                {Number(line.itemDiscountAmount) > 0 && <small className="receipt-line-detail">Item discount: -{money(line.itemDiscountAmount)}</small>}
                {Number(line.billDiscountAmount) > 0 && <small className="receipt-line-detail">Bill discount: -{money(line.billDiscountAmount)}</small>}
                {Number(line.shareholderDiscountAmount) > 0 && <small className="receipt-line-detail">Member discount: -{money(line.shareholderDiscountAmount)}</small>}
                {Number(line.vatAmount) > 0 && <small className="receipt-line-detail">VAT: {money(line.vatAmount)}</small>}
              </td>
              <td className="r">{formatLineQuantity(line)}</td>
              <td className="r">{money(line.mrp)}</td>
              <td className="r">{money(line.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <hr />
      <div className="receipt-row"><span><T>{"Subtotal"}</T></span><span>{money(receipt.subtotal)}</span></div>
      {Number(receipt.otherDiscountAmount) > 0 && <div className="receipt-row"><span><T>{"Discount"}</T></span><span>-{money(receipt.otherDiscountAmount)}</span></div>}
      {Number(receipt.shareholderDiscountAmount) > 0 && <div className="receipt-row"><span><T>{"Member discount"}</T></span><span>-{money(receipt.shareholderDiscountAmount)}</span></div>}
      {Number(receipt.vatAmount) > 0 && <div className="receipt-row"><span><T>{"VAT"}</T></span><span>{money(receipt.vatAmount)}</span></div>}
      <div className="receipt-row receipt-grand"><span><T>{"TOTAL (BDT)"}</T></span><span>{money(receipt.grandTotal)}</span></div>
      {payments.map((payment, index) => (
        <div key={`${payment.method}-${index}`} className="receipt-row"><span>{paymentMethodLabel(payment.method)}</span><span>{money(payment.amount)}</span></div>
      ))}
      <div className="receipt-center receipt-barcode-wrap">
        <OrderBarcode value={receipt.orderNumber} />
        <div>{receipt.orderNumber}</div>
        <div>Thank you for shopping!</div>
      </div>
    </div>
  );
}

export default function InvoiceModal({ receipt, onClose }) {
  const [width, setWidth] = useState('80mm');
  const [printReady, setPrintReady] = useState(false);

  useEffect(() => setPrintReady(true), []);

  useEffect(() => {
    document.body.dataset.printMode = `receipt-${width}`;
    return () => { delete document.body.dataset.printMode; };
  }, [width]);

  function printReceipt() {
    document.body.dataset.printMode = `receipt-${width}`;
    window.print();
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        bare
        ariaLabel="Invoice"
        backdropClassName="print:static print:bg-transparent print:p-0"
        className="flex max-h-full w-full max-w-md flex-col rounded-xl bg-white shadow-xl print:max-h-none print:max-w-none print:shadow-none"
      >
        <div className="print-actions flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="font-semibold text-slate-900">Invoice · {receipt.orderNumber}</h2>
          <button type="button" onClick={onClose} aria-label="Close invoice" className="rounded p-1 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="print-actions flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 text-sm">
          <select aria-label="Paper width" value={width} onChange={(event) => setWidth(event.target.value)} className="rounded border border-slate-300 px-2 py-1">
            <option value="80mm">80mm</option>
            <option value="58mm">58mm</option>
          </select>
        </div>
        <div className="overflow-auto bg-slate-100 p-4 print:overflow-visible print:bg-white print:p-0">
          <div className="mx-auto bg-white p-2">
            <Receipt receipt={receipt} />
          </div>
        </div>
        <div className="print-actions flex flex-wrap justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <BluetoothPrintButton
            contentMode="receipt"
            buildBytes={async () => {
              let logo = null;
              try {
                logo = await prepareReceiptLogo('/brand/receipt-logo.png');
              } catch {
                logo = await prepareReceiptLogo(window.PUREBAZAR_RECEIPT_LOGO_PATH).catch(() => null);
              }
              return buildReceiptEscPos(receipt, width, (canvasWidth, canvasHeight) => {
                const canvas = document.createElement('canvas');
                canvas.width = canvasWidth;
                canvas.height = canvasHeight;
                return canvas;
              }, logo).bytes;
            }}
          />
          <button type="button" onClick={printReceipt} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white"><Printer size={15} /> <T>{"Print Receipt"}</T></button>
        </div>
      </Modal>
      {printReady && createPortal(
        <div id="pos-print-area">
          <Receipt receipt={receipt} />
        </div>,
        document.body,
      )}
    </>
  );
}
