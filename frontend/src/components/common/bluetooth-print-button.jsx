'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createBluetoothConnectionManager,
  getBluetoothStatusText,
  getLastPrinterId,
  getPrinterSettings,
  OPTIONAL_SERVICES,
  sendBluetoothBytes,
  sendBluetoothLabelJobs,
  buildBluetoothTestPrintBytes,
  buildBluetoothSpeedTestJob,
  BLUETOOTH_SPEED_PRESETS,
  savePrinterSettings,
} from '@/services/webBluetoothPrint';

const STATUS_DOT_CLASSES = {
  connected: 'bg-green-500',
  connecting: 'bg-yellow-400',
  disconnected: 'bg-slate-400',
  lost: 'bg-red-500',
};

function formatElementSize(result) {
  const width = Number(result.elementWidth) || 0;
  const height = Number(result.elementHeight) || 0;
  return `${width}x${height} px`;
}

export default function BluetoothPrintButton({
  contentMode,
  buildBytes,
  disabled = false,
  onUsbPrint,
  settings,
  label = 'Print',
  onPrinterSettingsDevice,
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
  const fallbackRetryRef = useRef(false);
  const [speedResults, setSpeedResults] = useState([]);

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
        if (typeof onPrinterSettingsDevice === 'function') {
          onPrinterSettingsDevice(connection?.device?.id || getLastPrinterId());
        }
      }
    });
    managerRef.current = manager;

    async function reconnectLastPrinter() {
      const lastPrinterId = getLastPrinterId();
      if (!lastPrinterId || typeof navigator.bluetooth.getDevices !== 'function') return;
      try {
        const devices = await navigator.bluetooth.getDevices();
        const lastDevice = devices.find((candidate) => candidate.id === lastPrinterId);
        if (lastDevice) {
          await manager.reconnect(lastDevice);
          if (typeof onPrinterSettingsDevice === 'function') onPrinterSettingsDevice(lastPrinterId);
        }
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
      if (typeof onPrinterSettingsDevice === 'function') onPrinterSettingsDevice(device.id);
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
    const useFallbackRetry = fallbackRetryRef.current;
    fallbackRetryRef.current = false;
    try {
      if (document?.fonts?.ready) await document.fonts.ready;
      let printerSettings = getPrinterSettings(connection.device?.id);
      if (useFallbackRetry) {
        printerSettings = { ...printerSettings, chunkSize: 180, delayMs: 10 };
      }
      const result = await buildBytes(printerSettings);
      const bytes = result instanceof Uint8Array ? result : result?.bytes;
      if (!(bytes instanceof Uint8Array)) throw new Error('Bluetooth printer output must be a Uint8Array.');
      if (!bytes || bytes.length === 0) throw new Error('There is no printer output to send.');
      const labelJobs = contentMode === 'label' ? result?.jobs : null;
      if (contentMode === 'label' && (!Array.isArray(labelJobs) || labelJobs.length === 0)) {
        throw new Error('Bluetooth label output is missing individual print jobs.');
      }
      if (result && typeof result === 'object') {
        const labelMode = contentMode === 'label';
        if (Number(result.blackPixelCount) === 0) {
          setNotice([
            labelMode ? 'Label rendered blank' : 'Receipt rendered blank',
            ...(labelMode ? [
              `Label size ${result.labelSizeMm || 'unknown'}`,
              `Canvas ${result.canvasWidth || 0}x${result.canvasHeight || 0} px`,
              `Bytes sent ${bytes.length}`,
            ] : [
              `Element ${formatElementSize(result)}`,
              `Measured ${Number(result.measuredElementWidth) || 0}x${Number(result.measuredElementHeight) || 0} px`,
              `Canvas ${result.canvasWidth || 0}x${result.canvasHeight || 0}`,
              `Black before threshold: ${Number(result.blackPixelCountBeforeThreshold) || 0}`,
              'Black after threshold: 0',
            ]),
            result.debug || '',
          ].join(' · '));
          setPreview({
            previewUrl: result.previewUrl || '',
            totalBytes: bytes.length,
            blackPixelCount: 0,
            blackByteCount: Number(result.blackByteCount) || 0,
            elementWidth: Number(result.elementWidth) || 0,
            elementHeight: Number(result.elementHeight) || 0,
            canvasWidth: Number(result.canvasWidth) || 0,
            canvasHeight: Number(result.canvasHeight) || 0,
            blackPixelCountBeforeThreshold: Number(result.blackPixelCountBeforeThreshold) || 0,
            blackPixelCountAfterThreshold: Number(result.blackPixelCount) || 0,
            debug: result.debug || '',
            labelSizeMm: result.labelSizeMm || '',
            bytesSent: Number(result.bytesSent) || bytes.length,
          });
          return;
        }
        setPreview({
          previewUrl: result.previewUrl || '',
          totalBytes: bytes.length,
          blackPixelCount: Number(result.blackPixelCount) || 0,
          blackByteCount: Number(result.blackByteCount) || 0,
          elementWidth: Number(result.elementWidth) || 0,
          elementHeight: Number(result.elementHeight) || 0,
          canvasWidth: Number(result.canvasWidth) || 0,
          canvasHeight: Number(result.canvasHeight) || 0,
          blackPixelCountBeforeThreshold: Number(result.blackPixelCountBeforeThreshold) || 0,
          blackPixelCountAfterThreshold: Number(result.blackPixelCount) || 0,
          debug: result.debug || '',
          labelSizeMm: result.labelSizeMm || '',
          bytesSent: Number(result.bytesSent) || bytes.length,
        });
        setNotice(labelMode
          ? `Label size ${result.labelSizeMm || 'unknown'} · Canvas ${result.canvasWidth || 0}x${result.canvasHeight || 0} px · Black pixels ${Number(result.blackPixelCount) || 0} · Bytes sent ${bytes.length}`
          : [
            `Element ${formatElementSize(result)}`,
            `Measured ${Number(result.measuredElementWidth) || 0}x${Number(result.measuredElementHeight) || 0} px`,
            `Canvas ${result.canvasWidth || 0}x${result.canvasHeight || 0}`,
            `Black before threshold: ${Number(result.blackPixelCountBeforeThreshold) || 0}`,
            `Black after threshold: ${Number(result.blackPixelCount) || 0}`,
            result.debug || '',
          ].join(' · '));
      }
      console.log(`[Bluetooth ${contentMode === 'label' ? 'label TSPL' : 'receipt'}] totalBytes=${bytes.length}`);
      const sendResult = contentMode === 'label'
        ? await sendBluetoothLabelJobs(connection.device, connection.characteristic, labelJobs, {
          delayMs: printerSettings.delayMs,
          chunkSize: printerSettings.chunkSize,
          labelDelayMs: printerSettings.labelDelayMs,
          onProgress: ({ current, total }) => setNotice(`Printing ${current}/${total}...`),
        })
        : await sendBluetoothBytes(connection.device, connection.characteristic, bytes, {
          delayMs: printerSettings.delayMs,
          chunkSize: printerSettings.chunkSize,
          onProgress: ({ sent, total }) => {
            const percent = total > 0 ? Math.floor((sent / total) * 100) : 100;
            setNotice(`Sending ${percent}% (${sent} / ${total} bytes)`);
          },
        });
      const elapsedSeconds = (sendResult.elapsedMs / 1000).toFixed(2);
      if (contentMode === 'label') {
        setNotice(`Sent ${sendResult.sent}/${sendResult.total} labels · ${elapsedSeconds}s`);
        fallbackRetryRef.current = false;
        return;
      }
      const bytesPerSecond = sendResult.elapsedMs > 0
        ? Math.round(sendResult.total * 1000 / sendResult.elapsedMs)
        : sendResult.total;
      setNotice(`Sent to printer · ${elapsedSeconds}s · ${bytesPerSecond} bytes/s`);
      fallbackRetryRef.current = false;
    } catch (printError) {
      if (!useFallbackRetry) fallbackRetryRef.current = true;
      setError(printError.message || 'Unable to send data to the Bluetooth printer.');
      setNotice('');
    } finally {
      setBusy(false);
    }
  }

  async function speedTest() {
    const connection = managerRef.current?.getConnection();
    if (!connection) return;
    setBusy(true);
    setError('');
    setSpeedResults([]);
    try {
      if (document?.fonts?.ready) await document.fonts.ready;
      const printerSettings = getPrinterSettings(connection.device?.id);
      const receiptResult = await buildBytes(printerSettings);
      const receiptBytes = receiptResult instanceof Uint8Array ? receiptResult : receiptResult?.bytes;
      if (!(receiptBytes instanceof Uint8Array)) throw new Error('Bluetooth receipt output is unavailable.');
      const results = [];
      for (const preset of BLUETOOTH_SPEED_PRESETS) {
        setNotice(`Speed test: printing ${preset.label}...`);
        const job = buildBluetoothSpeedTestJob(receiptBytes, preset.label);
        const sent = await sendBluetoothBytes(connection.device, connection.characteristic, job, {
          chunkSize: preset.chunkSize,
          delayMs: preset.delayMs,
        });
        const bytesPerSecond = sent.elapsedMs > 0
          ? Math.round(sent.total * 1000 / sent.elapsedMs)
          : sent.total;
        results.push({ ...preset, elapsedMs: sent.elapsedMs, bytes: sent.total, bytesPerSecond });
        setSpeedResults([...results]);
      }
      setNotice('Speed test complete. Choose a preset below.');
    } catch (speedError) {
      setError(speedError.message || 'Unable to run the Bluetooth speed test.');
      setNotice('');
    } finally {
      setBusy(false);
    }
  }

  function choosePreset(preset) {
    const deviceId = managerRef.current?.getConnection()?.device?.id || getLastPrinterId();
    savePrinterSettings({
      ...getPrinterSettings(deviceId),
      chunkSize: preset.chunkSize,
      delayMs: preset.delayMs,
    }, deviceId);
    setNotice(`Saved printer preset ${preset.label} (${preset.chunkSize}/${preset.delayMs} ms).`);
  }

  async function testPrint() {
    const connection = managerRef.current?.getConnection();
    if (!connection) return;
    setBusy(true);
    setNotice('Sending test print...');
    setError('');
    try {
      const printerSettings = getPrinterSettings(connection.device?.id);
      const testOutput = buildBluetoothTestPrintBytes();
      const sentParts = [];
      for (const part of testOutput.parts) {
        await sendBluetoothBytes(connection.device, connection.characteristic, part.bytes, {
          delayMs: printerSettings.delayMs,
          chunkSize: printerSettings.chunkSize,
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
      {preview && contentMode !== 'label' && (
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
          <p className="mt-1 text-xs text-slate-600">
            Element: {preview.elementWidth}x{preview.elementHeight} px · Canvas: {preview.canvasWidth}x{preview.canvasHeight} px
          </p>
          <p className="text-xs text-slate-600">
            Black pixels before threshold: {preview.blackPixelCountBeforeThreshold} · after threshold: {preview.blackPixelCountAfterThreshold}
          </p>
          {preview.debug && <p className="text-xs font-medium text-red-700">{preview.debug}</p>}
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
      {preview && contentMode === 'label' && (
        <div className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-600">
          {preview.previewUrl && (
            <img
              src={preview.previewUrl}
              alt="1-bit Bluetooth label bitmap preview"
              className="mx-auto mb-2 block max-h-64 w-auto border border-slate-200 bg-white"
            />
          )}
          Label size: {preview.labelSizeMm || 'unknown'} · Canvas: {preview.canvasWidth}x{preview.canvasHeight} px · Black pixels: {preview.blackPixelCount} · Bytes sent: {preview.bytesSent}
          {preview.debug && <p className="mt-1 text-xs text-slate-500">{preview.debug}</p>}
        </div>
      )}
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {settings && (
        <details className="w-full rounded-lg border border-slate-200 px-3 py-2 sm:min-w-72 sm:max-w-md">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Printer settings</summary>
          <div className="mt-3 flex flex-col gap-3">
            {settings}
            {speedResults.length > 0 && (
              <div className="rounded border border-slate-200 p-2">
                {speedResults.map((preset) => (
                  <div key={preset.label} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
                    <span className="text-xs text-slate-700">
                      {preset.label}: {(preset.elapsedMs / 1000).toFixed(2)}s · {preset.bytesPerSecond} bytes/s
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => choosePreset(preset)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs font-medium"
                    >
                      Use
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={!connected || busy}
              onClick={speedTest}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-green-600 bg-white px-3 py-2 text-sm font-medium text-green-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Speed test
            </button>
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
