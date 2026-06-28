import GaugeChart from './GaugeChart';
import SparkLine from './SparkLine';
import './SensorCard.css';

export default function SensorCard({ sensorKey, config, data, online, history }) {
  const { title, subtitle, icon, accent, accentRaw, metrics: getMetrics, sparkKey, sparkLabel } = config;
  const metrics = getMetrics(data);

  // Extract sparkline data from history
  const sparkData = history.map((h) => {
    const val = h[sparkKey];
    return typeof val === 'number' ? val : parseFloat(val) || 0;
  });

  // Find the metric with gauge: true
  const gaugeMetric = metrics.find((m) => m.gauge);

  // Non-gauge metrics
  const valueMetrics = metrics.filter((m) => !m.gauge);

  return (
    <div
      className={`sensor-card ${online ? 'online' : 'offline'}`}
      style={{ '--card-accent': accent, '--card-accent-raw': accentRaw }}
    >
      {/* Card glow border */}
      <div className="sensor-card-glow" />

      {/* Header */}
      <div className="sensor-card-header">
        <div className="sensor-card-title-group">
          <span className="sensor-card-icon">{icon}</span>
          <div>
            <h3 className="sensor-card-title">{title}</h3>
            <p className="sensor-card-subtitle">{subtitle}</p>
          </div>
        </div>
        <div className={`sensor-card-badge ${online ? 'online' : 'offline'}`}>
          <span className="sensor-card-badge-dot" />
          {online ? 'Live' : 'Offline'}
        </div>
      </div>

      {/* Offline overlay */}
      {!online && (
        <div className="sensor-card-offline-overlay">
          <span className="sensor-card-offline-icon">⚡</span>
          <span>Module Disconnected</span>
        </div>
      )}

      {/* Body — only show if online */}
      {online && data && (
        <div className="sensor-card-body">
          {/* Gauge + Value metrics side-by-side */}
          <div className="sensor-card-data">
            {gaugeMetric && (
              <GaugeChart
                value={parseFloat(gaugeMetric.value) || 0}
                min={gaugeMetric.min}
                max={gaugeMetric.max}
                color={accentRaw}
                label={gaugeMetric.unit}
              />
            )}

            <div className="sensor-card-metrics">
              {valueMetrics.map((m) => (
                <div key={m.label} className="sensor-card-metric">
                  <span className="metric-label">{m.label}</span>
                  <span className="metric-value">
                    {m.value != null
                      ? typeof m.value === 'number'
                        ? m.value.toFixed(m.unit === '' ? 0 : 2)
                        : m.value
                      : '—'}
                    <span className="metric-unit">{m.unit}</span>
                  </span>
                </div>
              ))}
              {/* Show gauge metric as text too */}
              {gaugeMetric && (
                <div className="sensor-card-metric">
                  <span className="metric-label">{gaugeMetric.label}</span>
                  <span className="metric-value">
                    {gaugeMetric.value != null
                      ? parseFloat(gaugeMetric.value).toFixed(1)
                      : '—'}
                    <span className="metric-unit">{gaugeMetric.unit}</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Sparkline */}
          <SparkLine
            data={sparkData}
            color={accentRaw}
            label={sparkLabel}
            height={60}
          />
        </div>
      )}
    </div>
  );
}
