import { useState, useEffect, useRef, useCallback } from 'react';
import { ref, onValue, push, set } from 'firebase/database';
import { db } from './firebase';
import Header from './components/Header';
import ModuleStatus from './components/ModuleStatus';
import SensorCard from './components/SensorCard';
import LoginPage from './components/LoginPage';
import HistoryPage from './components/HistoryPage';
import './App.css';

const MAX_SPARKLINE = 50;

// Sensor configurations
const SENSOR_CONFIG = {
  analog: {
    title: 'TEMT6000',
    subtitle: 'Light Sensor',
    icon: '☀️',
    accent: 'var(--color-analog)',
    accentRaw: '#f59e0b',
    metrics: (data) => [
      { label: 'Brightness', value: data?.brightness, unit: '%', gauge: true, min: 0, max: 100 },
      { label: 'Voltage', value: data?.voltage, unit: 'V' },
      { label: 'Raw ADC', value: data?.raw, unit: '' },
    ],
    sparkKey: 'brightness',
    sparkLabel: 'Brightness %',
  },
  digital: {
    title: 'DHT22',
    subtitle: 'Temp & Humidity',
    icon: '🌡️',
    accent: 'var(--color-digital)',
    accentRaw: '#10b981',
    metrics: (data) => [
      { label: 'Temperature', value: data?.temperature, unit: '°C' },
      { label: 'Humidity', value: data?.humidity, unit: '%RH', gauge: true, min: 0, max: 100 },
    ],
    sparkKey: 'temperature',
    sparkLabel: 'Temperature °C',
  },
  aht20: {
    title: 'AHT20',
    subtitle: 'Temp & Humidity',
    icon: '💧',
    accent: 'var(--color-aht20)',
    accentRaw: '#06b6d4',
    metrics: (data) => [
      { label: 'Temperature', value: data?.temperature, unit: '°C' },
      { label: 'Humidity', value: data?.humidity, unit: '%RH', gauge: true, min: 0, max: 100 },
    ],
    sparkKey: 'temperature',
    sparkLabel: 'Temperature °C',
  },
  bmp280: {
    title: 'BMP280',
    subtitle: 'Pressure & Altitude',
    icon: '🌤️',
    accent: 'var(--color-bmp280)',
    accentRaw: '#8b5cf6',
    metrics: (data) => [
      { label: 'Pressure', value: data?.pressure, unit: 'hPa' },
      { label: 'Temperature', value: data?.temperature, unit: '°C' },
      { label: 'Altitude', value: data?.altitude, unit: 'm' },
    ],
    sparkKey: 'pressure',
    sparkLabel: 'Pressure hPa',
  },
};

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('token'));
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [activeTab, setActiveTab] = useState('dashboard');

  const [hubOnline, setHubOnline] = useState(false);
  const hubTimeoutRef = useRef(null);
  const prevLastUpdateRef = useRef(0);

  const [sensorData, setSensorData] = useState({
    status: { analog: false, digital: false, aht20: false, bmp280: false, lastUpdate: 0 },
    analog: null,
    digital: null,
    aht20: null,
    bmp280: null,
  });
  const [history, setHistory] = useState({ analog: [], digital: [], aht20: [], bmp280: [] });
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);
  const lastTimestampRef = useRef(0);

  useEffect(() => {
    if (!isAuthenticated) return;

    const sensorsRef = ref(db, 'sensors');
    const unsubscribe = onValue(sensorsRef, (snapshot) => {
      const data = snapshot.val();
      if (!data) return;

      const lastUpdateTs = data.status?.lastUpdate || 0;
      const clientTs = Math.floor(Date.now() / 1000);

      // Determine if hub is online
      let isOnline = false;
      if (prevLastUpdateRef.current === 0) {
        // Initial load: check if last update is within 60 seconds
        isOnline = Math.abs(clientTs - lastUpdateTs) < 60;
      } else {
        // Subsequent updates: online if the timestamp has advanced or is very recent
        isOnline = lastUpdateTs > prevLastUpdateRef.current || Math.abs(clientTs - lastUpdateTs) < 60;
      }

      prevLastUpdateRef.current = lastUpdateTs;
      setHubOnline(isOnline);

      if (isOnline) {
        if (hubTimeoutRef.current) clearTimeout(hubTimeoutRef.current);
        hubTimeoutRef.current = setTimeout(() => {
          setHubOnline(false);
        }, 7000); // 7s timeout watchdog
      }

      setSensorData(data);
      setFirebaseConnected(true);
      setLastUpdate(new Date());

      // Update sparkline history for each sensor
      const now = Date.now();
      // Throttle history saves to max once per second to avoid flooding Firebase
      const shouldSaveHistory = isOnline && (now - lastTimestampRef.current > 1000);
      
      const sensors = ['analog', 'digital', 'aht20', 'bmp280'];
      setHistory(prev => {
        const next = { ...prev };
        sensors.forEach(key => {
          if (isOnline && data[key] && data.status?.[key]) {
            const entry = { ...data[key], _receivedAt: now };
            next[key] = [...prev[key].slice(-(MAX_SPARKLINE - 1)), entry];
            
            // Persist to Firebase history (throttled)
            if (shouldSaveHistory) {
              push(ref(db, 'sensorHistory'), { ...entry, sensor: key }).catch(() => {});
            }
          }
        });
        return next;
      });

      if (shouldSaveHistory) {
        lastTimestampRef.current = now;
      }
    }, (error) => {
      console.error('Firebase connection error:', error);
      setFirebaseConnected(false);
    });

    return () => {
      unsubscribe();
      if (hubTimeoutRef.current) clearTimeout(hubTimeoutRef.current);
    };
  }, [isAuthenticated]);

  const handleLogin = (newToken) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken('');
    setIsAuthenticated(false);
  };

  if (!isAuthenticated) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const onlineCount = hubOnline
    ? Object.values(sensorData.status).filter((v) => v === true).length
    : 0;

  const activeSensors = Object.entries(SENSOR_CONFIG).filter(
    ([key]) => hubOnline && !!sensorData.status[key]
  );

  return (
    <div className="app">
      <Header
        connected={firebaseConnected && hubOnline}
        lastUpdate={lastUpdate}
        onlineCount={onlineCount}
        isAuthenticated={isAuthenticated}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLogout={handleLogout}
      />

      {activeTab === 'dashboard' ? (
        <>
          <ModuleStatus status={sensorData.status} hubOnline={hubOnline} />
          <main className="sensor-grid">
            {activeSensors.length > 0 ? (
              activeSensors.map(([key, config]) => (
                <SensorCard
                  key={key}
                  sensorKey={key}
                  config={config}
                  data={sensorData[key]}
                  online={true}
                  history={history[key] || []}
                />
              ))
            ) : (
              <div className="no-active-sensors">
                <span className="no-sensors-icon">🔌</span>
                <h3>No Active Modules Detected</h3>
                <p>Please connect one or more sensor modules to start monitoring.</p>
              </div>
            )}
          </main>
        </>
      ) : (
        <HistoryPage />
      )}

    </div>
  );
}
