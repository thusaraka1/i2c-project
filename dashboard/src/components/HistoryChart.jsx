import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import './HistoryChart.css';

const SENSOR_METRICS = {
  analog: [
    { key: 'brightness', name: 'Brightness (%)', color: '#f59e0b' }, // amber
    { key: 'voltage', name: 'Voltage (V)', color: '#fbbf24' }
  ],
  digital: [
    { key: 'temperature', name: 'Temperature (°C)', color: '#10b981' }, // emerald
    { key: 'humidity', name: 'Humidity (%RH)', color: '#34d399' }
  ],
  aht20: [
    { key: 'temperature', name: 'Temperature (°C)', color: '#06b6d4' }, // cyan
    { key: 'humidity', name: 'Humidity (%RH)', color: '#67e8f9' }
  ],
  bmp280: [
    { key: 'pressure', name: 'Pressure (hPa)', color: '#8b5cf6' }, // violet
    { key: 'altitude', name: 'Altitude (m)', color: '#a78bfa' },
    { key: 'temperature', name: 'Temperature (°C)', color: '#c4b5fd' }
  ]
};

export default function HistoryChart({ data, sensor }) {
  if (!data || data.length === 0 || sensor === 'all') return null;

  const metrics = SENSOR_METRICS[sensor] || [];

  // Sort data chronologically for Recharts (oldest to newest)
  const chartData = [...data]
    .sort((a, b) => a._receivedAt - b._receivedAt)
    .map(item => ({
      ...item,
      timeLabel: new Date(item._receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    }));

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="custom-tooltip">
          <p className="tooltip-time">{label}</p>
          {payload.map((entry, index) => (
            <div key={index} className="tooltip-item" style={{ color: entry.color }}>
              <span className="tooltip-name">{entry.name}:</span>
              <span className="tooltip-value">{entry.value}</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="history-chart-container">
      <div className="history-chart-wrapper">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" vertical={false} />
            <XAxis 
              dataKey="timeLabel" 
              stroke="#94a3b8" 
              fontSize={12} 
              tickMargin={10} 
              minTickGap={30}
            />
            <YAxis 
              stroke="#94a3b8" 
              fontSize={12} 
              tickFormatter={(val) => Math.round(val)} 
              width={50}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ paddingTop: '20px', fontSize: '14px' }} />
            
            {metrics.map((metric) => (
              <Line
                key={metric.key}
                type="monotone"
                dataKey={metric.key}
                name={metric.name}
                stroke={metric.color}
                strokeWidth={3}
                dot={false}
                activeDot={{ r: 6, fill: metric.color, stroke: '#0f172a', strokeWidth: 2 }}
                animationDuration={800}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
