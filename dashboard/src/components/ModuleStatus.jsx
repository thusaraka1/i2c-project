import './ModuleStatus.css';

const MODULES = [
  { key: 'analog',  label: 'TEMT6000', icon: '☀️', color: 'var(--color-analog)' },
  { key: 'digital', label: 'DHT22',    icon: '🌡️', color: 'var(--color-digital)' },
  { key: 'aht20',   label: 'AHT20',    icon: '💧', color: 'var(--color-aht20)' },
  { key: 'bmp280',  label: 'BMP280',   icon: '🌤️', color: 'var(--color-bmp280)' },
];

export default function ModuleStatus({ status, hubOnline }) {
  const busEnabled = hubOnline && status?.busEnabled !== false;

  return (
    <div className="module-status-bar">
      {/* I2C Bus Status Pill */}
      <div
        className={`module-pill bus-pill ${busEnabled ? 'bus-on' : 'bus-off'}`}
        style={{ '--pill-color': busEnabled ? '#22c55e' : '#ef4444' }}
        title={busEnabled
          ? 'I2C bus is active — modules can communicate'
          : 'I2C bus is disabled — press hardware button to enable'}
      >
        <span className="module-pill-dot" />
        <span className="module-pill-icon">🛡️</span>
        <span className="module-pill-label">I2C Bus</span>
        <span className="module-pill-status">
          {busEnabled ? 'Active' : 'Off'}
        </span>
      </div>

      {/* Separator */}
      <div className="bus-separator" />

      {/* Sensor Module Pills */}
      {MODULES.map(({ key, label, icon, color }) => {
        const online = hubOnline && busEnabled && !!status[key];
        return (
          <div
            key={key}
            className={`module-pill ${online ? 'online' : 'offline'}`}
            style={{ '--pill-color': color }}
          >
            <span className="module-pill-dot" />
            <span className="module-pill-icon">{icon}</span>
            <span className="module-pill-label">{label}</span>
            <span className="module-pill-status">
              {!busEnabled ? 'Bus Off' : online ? 'Online' : 'Offline'}
            </span>
          </div>
        );
      })}
    </div>
  );
}
