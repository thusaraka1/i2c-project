import { useMemo } from 'react';
import './SparkLine.css';

export default function SparkLine({ data = [], color = '#06b6d4', label = '', height = 60 }) {
  const width = 280;
  const padding = { top: 4, bottom: 4, left: 0, right: 0 };

  const points = useMemo(() => {
    if (data.length < 2) return null;

    const values = data.map((d) => (typeof d === 'number' ? d : 0));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;

    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    return values.map((v, i) => ({
      x: padding.left + (i / (values.length - 1)) * chartW,
      y: padding.top + chartH - ((v - min) / range) * chartH,
    }));
  }, [data, height]);

  if (!points) {
    return (
      <div className="sparkline" style={{ height }}>
        <span className="sparkline-empty">Waiting for data…</span>
      </div>
    );
  }

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  // Area fill path (line + close to bottom)
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;

  const gradientId = `spark-grad-${label.replace(/\s+/g, '-')}`;

  return (
    <div className="sparkline">
      {label && <span className="sparkline-label">{label}</span>}
      <svg viewBox={`0 0 ${width} ${height}`} className="sparkline-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Area fill */}
        <path d={areaPath} fill={`url(#${gradientId})`} />

        {/* Line */}
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Last point dot */}
        <circle
          cx={points[points.length - 1].x}
          cy={points[points.length - 1].y}
          r="3"
          fill={color}
          className="sparkline-dot"
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
    </div>
  );
}
