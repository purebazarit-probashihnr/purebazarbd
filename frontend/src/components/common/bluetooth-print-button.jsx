'use client';

import { useEffect, useState } from 'react';
import {
  OPTIONAL_SERVICES,
  discoverWritableCharacteristic,
  getLastPrinterId,
  getPaperMode,
  rememberPrinter,
  sendBluetoothBytes,
  setPaperMode,
} from '@/services/webBluetoothPrint';

export default function BluetoothPrintButton({ contentMode, buildBytes, disabled = false }) {
  const [available, setAvailable] = useState(false);
  const [paperMode, setMode] = useState(contentMode);
  const [printerId, setPrinterId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState('');

  useEffect(() => {
    setAvailable(Boolean(window.isSecureContext && navigator.bluetooth));
    const lastId = getLastPrinterId();
    setPrinterId(lastId || '');
    setMode(getPaperMode(lastId) || contentMode);
  }, [contentMode]);

  function changePaperMode(event) {
    const nextMode = event.target.value;
    setMode(nextMode);
    if (printerId) setPaperMode(printerId, nextMode);
    setNotice('');
    setError('');
  }

  async function printViaBluetooth() {
    setBusy(true);
    setNotice('');
    setError('');
    setReport('');
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: OPTIONAL_SERVICES,
      });
      const { characteristic, report: serviceReport } = await discoverWritableCharacteristic(device);
      if (!characteristic) {
        setReport(serviceReport);
        setError('Printer connected but no writable port found. Send the report to the developer.');
        return;
      }

      rememberPrinter(device.id, characteristic.uuid);
      setPrinterId(device.id);
      const savedMode = getPaperMode(device.id);
      const selectedMode = savedMode || contentMode;
      setMode(selectedMode);
      if (!savedMode) setPaperMode(device.id, selectedMode);
      if (selectedMode !== contentMode) {
        setError(`This screen sends ${contentMode === 'label' ? 'labels' : 'receipts'}. Change Paper to ${contentMode === 'label' ? 'Label' : 'Receipt'} to send this content.`);
        return;
      }

      const bytes = buildBytes();
      if (!bytes || bytes.length === 0) throw new Error('There is no printer output to send.');
      await sendBluetoothBytes(device, characteristic, bytes);
      setNotice('Sent to printer');
    } catch (printError) {
      setError(printError.message || 'Unable to send data to the Bluetooth printer.');
    } finally {
      setBusy(false);
    }
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report);
      setNotice('Report copied');
      setError('Printer connected but no writable port found. Send the report to the developer.');
    } catch (copyError) {
      setError(copyError.message || 'Unable to copy the printer report.');
    }
  }

  if (!available) return null;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        <span>Paper: Label or Receipt</span>
        <select value={paperMode} onChange={changePaperMode} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3">
          <option value="label">Label</option>
          <option value="receipt">Receipt</option>
        </select>
      </label>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={printViaBluetooth}
        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? 'Sending...' : 'Print via Bluetooth'}
      </button>
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {report && (
        <button type="button" onClick={copyReport} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">
          Copy report
        </button>
      )}
    </div>
  );
}
