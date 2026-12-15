'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createBluetoothConnectionManager,
  getBluetoothStatusText,
  getLastPrinterId,
  OPTIONAL_SERVICES,
  sendBluetoothBytes,
  buildBluetoothTestPrintBytes,
} from '@/services/webBluetoothPrint';

const STATUS_DOT_CLASSES = {
  connected: 'bg-green-500',
  connecting: 'bg-yellow-400',
  disconnected: 'bg-slate-400',
  lost: 'bg-red-500',
};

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
  const [isPhone, setIsPhone] = useState(false);
  const [preview, setPreview] = useState(null);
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
      if (!navigator.bluetooth) throw new Error('Bluetooth unavailable on this browser or device.');
      const deviceRequest = navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: OPTIONAL_SERVICES,
      });
      const device = await deviceRequest;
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
    setPreview(null);
    try {
      if (document?.fonts?.ready) await document.fonts.ready;
      const result = await buildBytes({});
      const bytes = result instanceof Uint8Array ? result : result?.bytes;
      if (!(bytes instanceof Uint8Array)) throw new Error('Bluetooth printer output must be a Uint8Array.');
      if (!bytes || bytes.length === 0) throw new Error('There is no printer output to send.');
      if (result && typeof result === 'object') {
        if (Number(result.blackPixelCount) === 0) {
          setNotice('Receipt rendered blank');
          setPreview({
            previewUrl: result.previewUrl || '',
            totalBytes: bytes.length,
            blackPixelCount: 0,
            blackByteCount: Number(result.blackByteCount) || 0,
          });
          return;
        }
        setPreview({
          previewUrl: result.previewUrl || '',
          totalBytes: bytes.length,
          blackPixelCount: Number(result.blackPixelCount) || 0,
          blackByteCount: Number(result.blackByteCount) || 0,
        });
      }
      console.log(`[Bluetooth label TSPL] totalBytes=${bytes.length}`);
      await sendBluetoothBytes(connection.device, connection.characteristic, bytes, {
        delayMs: 10,
        onProgress: ({ sent, total }) => {
          const percent = total > 0 ? Math.floor((sent / total) * 100) : 100;
          setNotice(`Sending ${percent}% (${sent} / ${total} bytes)`);
        },
      });
      setNotice('Sent to printer');
    } catch (printError) {
      setError(printError.message || 'Unable to send data to the Bluetooth printer.');
      setNotice('');
    } finally {
      setBusy(false);
    }
  }

  async function testPrint() {
    const connection = managerRef.current?.getConnection();
    if (!connection) return;
    setBusy(true);
    setNotice('Sending test print...');
    setError('');
    try {
      const testOutput = buildBluetoothTestPrintBytes();
      const sentParts = [];
      for (const part of testOutput.parts) {
        await sendBluetoothBytes(connection.device, connection.characteristic, part.bytes, {
          delayMs: 10,
          onProgress: ({ sent, total }) => {
            const percent = total > 0 ? Math.floor((sent / total) * 100) : 100;
            setNotice(`Test print ${part.name}: Sending ${percent}% (${sent} / ${total} bytes)`);
          },
        });
        sentParts.push(part.name);
      }
      setNotice(`Test print sent: ${sentParts.join(' | ')}`);
    } catch (testError) {
      setError(testError.message || 'Unable to send the printer test.');
      setNotice('');
    } finally {
      setBusy(false);
    }
  }

  const connected = status === 'connected';
  const statusText = getBluetoothStatusText(status, deviceName || 'printer');
  const printDisabled = disabled || busy || (isPhone && available && !connected);

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {preview && (
        <div className="w-full rounded-lg border border-slate-200 bg-white p-2">
          {preview.previewUrl && (
            <img
              src={preview.previewUrl}
              alt="Rendered 1-bit printer bitmap preview"
              className="mx-auto block max-h-64 w-auto border border-slate-200 bg-white"
            />
          )}
          <p className="mt-2 text-xs text-slate-600">
            Total bytes: {preview.totalBytes} · Black pixels: {preview.blackPixelCount} · Black bytes: {preview.blackByteCount}
          </p>
        </div>
      )}
      <span role="status" className="inline-flex min-h-10 items-center gap-2 text-sm text-slate-700">
        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT_CLASSES[status]}`} />
        {statusText}
      </span>
      {!connected && (
        <button
          type="button"
          disabled={busy}
          onClick={connectPrinter}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-green-600 bg-white px-4 py-2 text-sm font-semibold text-green-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Connecting...' : 'Connect Bluetooth'}
        </button>
      )}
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
      {settings && (
        <details className="w-full rounded-lg border border-slate-200 px-3 py-2 sm:min-w-72 sm:max-w-md">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Printer settings</summary>
          <div className="mt-3 flex flex-col gap-3">
            {settings}
            <button
              type="button"
              disabled={!connected || busy}
              onClick={testPrint}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Test print
            </button>
          </div>
        </details>
      )}
    </div>
  );
}
