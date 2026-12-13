import { getCode128Layout } from '@/services/barcodeEngine';

export default function BarcodeGraphic({ value, sizeKey = '38x25' }) {
  const layout = getCode128Layout(value);
  const heightMm = sizeKey === '32x18' ? 7 : sizeKey === '38x25' ? 10 : 12;
  const barRuns = [];
  for (let index = 0; index < layout.modules.length; index += 1) {
    if (!layout.modules[index]) continue;
    const start = index;
    while (index + 1 < layout.modules.length && layout.modules[index + 1]) index += 1;
    barRuns.push({ x: layout.quietModules + start, width: index - start + 1 });
  }
  return (
    <svg
      className="barcode-graphic"
      width={`${layout.widthMm}mm`}
      height={`${heightMm}mm`}
      style={{ width: `${layout.widthMm}mm`, height: `${heightMm}mm` }}
      viewBox={`0 0 ${layout.totalModules} 40`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Code 128 barcode ${value}`}
      shapeRendering="crispEdges"
    >
      {barRuns.map((bar, index) => (
        <rect
          key={index}
          x={bar.x}
          y={0}
          width={bar.width}
          height={34}
          fill="#111827"
        />
      ))}
      <text className="barcode-digits" x={layout.totalModules / 2} y="39" textAnchor="middle" fontSize="6pt" fill="#111827">{value}</text>
    </svg>
  );
}
