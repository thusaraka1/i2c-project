import './GaugeChart.css';

export default function GaugeChart({ value = 0, min = 0, max = 100, color = '#06b6d4', label = '' }) {
  const clamped = Math.min(Math.max(value, min), max);
  const percentage = ((clamped - min) / (max - min)) * 100;

  // SVG arc parameters
  const size = 120;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;

  // Arc from 135° to 405° (270° sweep)
  const startAngle = 135;
  const endAngle = 405;
  const sweepAngle = endAngle - startAngle; // 270°
  const fillAngle = startAngle + (sweepAngle * percentage) / 100;

  const toRad = (deg) => (deg * Math.PI) / 180;

  const arcPath = (from, to) => {
    const x1 = cx + radius * Math.cos(toRad(from));
    const y1 = cy + radius * Math.sin(toRad(from));
    const x2 = cx + radius * Math.cos(toRad(to));
    const y2 = cy + radius * Math.sin(toRad(to));
    const largeArc = to - from > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;
  };

  const displayValue = typeof value === 'number' ? value.toFixed(1) : '—';

  return (
    <div className="gauge-chart">
      <svg viewBox={`0 0 ${size} ${size}`} className="gauge-svg">
        {/* Background track */}
        <path
          d={arcPath(startAngle, endAngle)}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {/* Filled arc */}
        {percentage > 0 && (
          <path
            d={arcPath(startAngle, fillAngle)}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            className="gauge-fill"
            style={{
              filter: `drop-shadow(0 0 6px ${color})`,
            }}
          />
        )}
        {/* Center value */}
        <text x={cx} y={cy - 4} textAnchor="middle" className="gauge-value" fill="var(--text-primary)">
          {displayValue}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" className="gauge-label" fill="var(--text-muted)">
          {label}
        </text>
      </svg>
    </div>
  );
}
