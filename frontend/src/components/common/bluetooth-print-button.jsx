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

export default function BluetoothPrintButton({ contentMode, buildBytes, disabled = false }) {
  const [available, setAvailable] = useState(false);
  const [status, setStatus] = useState('disconnected');
  const [deviceName, setDeviceName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const managerRef = useRef(null);

  useEffect(() => {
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
    setBusy(true);
    setNotice('');
    setError('');
    try {
      let connection = managerRef.current.getConnection();
      if (!connection) {
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: OPTIONAL_SERVICES,
        });
        connection = await managerRef.current.connect(device);
        setDeviceName(device.name || device.id);
      }

      const bytes = await buildBytes();
      if (!bytes || bytes.length === 0) throw new Error('There is no printer output to send.');
      const startedAt = Date.now();
      const result = await sendBluetoothBytes(connection.device, connection.characteristic, bytes, {
        delayMs: 2,
        onProgress: ({ sent, total, elapsedMs }) => {
          setProgress(`sent ${sent} of ${total} bytes · ${(elapsedMs / 1000).toFixed(2)} s`);
        },
      });
      const elapsedSeconds = ((result.elapsedMs || Date.now() - startedAt) / 1000).toFixed(2);
      setNotice(`sent ${result.sent} of ${result.total} bytes · ${elapsedSeconds} s`);
      setProgress('');
    } catch (printError) {
      setError(printError.message || 'Unable to send data to the Bluetooth printer.');
    } finally {
      setBusy(false);
    }
  }

  if (!available) return null;

  const connected = status === 'connected';
  const statusText = getBluetoothStatusText(status, deviceName || 'printer');

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <span role="status" className="inline-flex min-h-10 items-center gap-2 text-sm text-slate-700">
        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT_CLASSES[status]}`} />
        {statusText}
      </span>
      {!connected && status !== 'connecting' && (
        <button
          type="button"
          disabled={busy}
          onClick={connectPrinter}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT_CLASSES[status]}`} />
          Connect Bluetooth
        </button>
      )}
      <button
        type="button"
        disabled={disabled || busy || status === 'connecting'}
        onClick={printToBluetooth}
        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        Print
      </button>
      {progress && <p role="status" className="text-sm text-slate-600">{progress}</p>}
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
