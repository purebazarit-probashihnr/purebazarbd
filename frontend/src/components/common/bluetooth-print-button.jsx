'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createBluetoothConnectionManager,
  getBluetoothStatusText,
  getLastPrinterId,
  OPTIONAL_SERVICES,
  sendBluetoothBytes,
} from '@/services/webBluetoothPrint';

const STATUS_DOT_CLASSES = {
  connected: 'bg-green-500',
  connecting: 'bg-yellow-400',
  disconnected: 'bg-slate-400',
  lost: 'bg-red-500',
};

function ExactBitmapPreview({ preview }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview?.rgba) return;
    canvas.width = preview.width;
    canvas.height = preview.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.putImageData(new ImageData(preview.rgba.slice(), preview.width, preview.height), 0, 0);
  }, [preview]);

  return (
    <canvas
      ref={canvasRef}
      className="h-auto max-h-28 max-w-full border border-slate-300 bg-white"
      aria-label="Exact 1-bit bitmap preview"
    />
  );
}

export default function BluetoothPrintButton({
  contentMode,
  buildBytes,
  disabled = false,
  onUsbPrint,
  settings,
  label = 'Print',
}) {
  const [available, setAvailable] = useState(false);
  const [status, setStatus] = useState('disconnected');
  const [deviceName, setDeviceName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [bitmapPreviews, setBitmapPreviews] = useState([]);
  const [isPhone, setIsPhone] = useState(false);
  const managerRef = useRef(null);

  useEffect(() => {
    const phone = window.matchMedia?.('(pointer: coarse)').matches
      || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    setIsPhone(Boolean(phone));
    const bluetoothAvailable = Boolean(window.isSecureContext && navigator.bluetooth);
    setAvailable(bluetoothAvailable);
    if (!bluetoothAvailable) return undefined;

    let active = true;
    const manager = createBluetoothConnectionManager((nextStatus) => {
      if (!active) return;
      setStatus(nextStatus);
      if (nextStatus === 'connected') {
        const connection = manager.getConnection();
        setDeviceName(connection?.device.name || connection?.device.id || '');
      }
    });
    managerRef.current = manager;

    async function reconnectLastPrinter() {
      const lastPrinterId = getLastPrinterId();
      if (!lastPrinterId || typeof navigator.bluetooth.getDevices !== 'function') return;
      try {
        const devices = await navigator.bluetooth.getDevices();
        const lastDevice = devices.find((candidate) => candidate.id === lastPrinterId);
        if (lastDevice) await manager.reconnect(lastDevice);
      } catch (reconnectError) {
        if (active) setError(reconnectError.message || 'Unable to reconnect to the Bluetooth printer.');
      }
    }

    reconnectLastPrinter();
    return () => {
      active = false;
      manager.dispose();
      managerRef.current = null;
    };
  }, []);

  async function connectPrinter() {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: OPTIONAL_SERVICES,
      });
      await managerRef.current.connect(device);
      setDeviceName(device.name || device.id);
    } catch (connectionError) {
      setError(connectionError.message || 'Unable to connect to the Bluetooth printer.');
    } finally {
      setBusy(false);
    }
  }

  async function printToBluetooth() {
    const connection = managerRef.current?.getConnection();
    if (!connection) {
      if (isPhone) return;
      setNotice('');
      if (typeof onUsbPrint === 'function') onUsbPrint();
      return;
    }
    await sendToConnectedPrinter(connection);
  }

  async function sendToConnectedPrinter(connection) {
    setBusy(true);
    setNotice('Sending...');
    setError('');
    setBitmapPreviews([]);
    try {
      if (document?.fonts?.ready) await document.fonts.ready;
      const bytes = await buildBytes({
        onBitmap: (preview) => {
          setBitmapPreviews((current) => [...current, preview]);
        },
      });
      if (!bytes || bytes.length === 0) throw new Error('There is no printer output to send.');
      await sendBluetoothBytes(connection.device, connection.characteristic, bytes);
      setNotice('Sent to printer');
    } catch (printError) {
      setError(printError.message || 'Unable to send data to the Bluetooth printer.');
      setNotice('');
    } finally {
      setBusy(false);
    }
  }

  const connected = status === 'connected';
  const statusText = getBluetoothStatusText(status, deviceName || 'printer');
  const printDisabled = disabled || busy || (isPhone && available && !connected);

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex w-full flex-wrap items-center justify-end gap-2 text-sm text-slate-700">
        {available ? (
          <>
            <span role="status" className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT_CLASSES[status]}`} />
              {connected ? deviceName || 'Printer' : statusText}
            </span>
            <button
              type="button"
              disabled={busy || status === 'connecting'}
              onClick={connectPrinter}
              className="inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:cursor-not-allowed disabled:opacity-50"
            >
              {connected ? 'Change' : 'Connect Bluetooth'}
            </button>
          </>
        ) : (
          <>
            <span role="status" className="text-slate-500">Bluetooth unavailable</span>
            <button
              type="button"
              disabled
              className="inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:cursor-not-allowed disabled:opacity-50"
            >
              Connect Bluetooth
            </button>
          </>
        )}
      </div>
      <button
        type="button"
        disabled={printDisabled}
        onClick={printToBluetooth}
        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? 'Sending...' : label}
      </button>
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {bitmapPreviews.length > 0 && (
        <div className="flex max-w-full flex-wrap justify-end gap-2" aria-label="Exact Bluetooth bitmap preview">
          {bitmapPreviews.map((preview, index) => (
            <ExactBitmapPreview key={index} preview={preview} />
          ))}
        </div>
      )}
      {settings && (
        <details className="w-full rounded-lg border border-slate-200 px-3 py-2 sm:min-w-72 sm:max-w-md">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Printer settings</summary>
          <div className="mt-3 flex flex-col gap-3">
            {settings}
          </div>
        </details>
      )}
    </div>
  );
}
