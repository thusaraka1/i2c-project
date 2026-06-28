import { useState, useEffect } from 'react';
import { ref, get } from 'firebase/database';
import { db } from '../firebase';
import HistoryChart from './HistoryChart';
import './HistoryPage.css';

export default function HistoryPage() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterSensor, setFilterSensor] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    fetchHistory();
  }, [filterSensor]);

  const fetchHistory = async () => {
    setLoading(true);
    setError('');
    try {
      const historyRef = ref(db, 'sensorHistory');
      const snapshot = await get(historyRef);
      const data = snapshot.val();

      if (!data) {
        setHistory([]);
        setLoading(false);
        return;
      }

      let historyArr = Object.values(data).sort((a, b) => b._receivedAt - a._receivedAt);

      // Filter by sensor
      if (filterSensor && filterSensor !== 'all') {
        historyArr = historyArr.filter(item => item.sensor === filterSensor);
      }

      // Filter by start date
      if (startDate) {
        const startMs = new Date(startDate).getTime();
        historyArr = historyArr.filter(item => item._receivedAt >= startMs);
      }

      // Filter by end date
      if (endDate) {
        const endMs = new Date(endDate).getTime();
        historyArr = historyArr.filter(item => item._receivedAt <= endMs);
      }

      // Limit to 500 for performance
      setHistory(historyArr.slice(0, 500));
    } catch (err) {
      setError('Failed to load history');
    } finally {
      setLoading(false);
    }
  };

  const formatValue = (item) => {
    if (item.sensor === 'analog') {
      return `${item.brightness}% / ${item.voltage}V`;
    }
    if (item.sensor === 'digital' || item.sensor === 'aht20') {
      return `${item.temperature}°C / ${item.humidity}%RH`;
    }
    if (item.sensor === 'bmp280') {
      return `${item.pressure}hPa / ${item.altitude}m`;
    }
    return JSON.stringify(item);
  };

  return (
    <div className="history-page">
      <div className="history-header">
        <h2>Sensor History</h2>
        <div className="history-filters">
          <div className="date-range-group">
            <input 
              type="datetime-local" 
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="date-input"
              title="Start Date"
            />
            <span className="filter-separator">to</span>
            <input 
              type="datetime-local" 
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="date-input"
              title="End Date"
            />
          </div>
          <div className="select-action-group">
            <select 
              value={filterSensor} 
              onChange={(e) => setFilterSensor(e.target.value)}
              className="sensor-select"
            >
              <option value="all">All Sensors</option>
              <option value="analog">TEMT6000 (Analog)</option>
              <option value="digital">DHT22 (Digital)</option>
              <option value="aht20">AHT20</option>
              <option value="bmp280">BMP280</option>
            </select>
            <button onClick={fetchHistory} className="refresh-btn">🔄 Refresh</button>
          </div>
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      {filterSensor !== 'all' && history.length > 0 && !loading && (
        <HistoryChart data={history} sensor={filterSensor} />
      )}

      <div className="table-container">
        {loading ? (
          <div className="loading-state">Loading history...</div>
        ) : history.length === 0 ? (
          <div className="empty-state">No history data available.</div>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Sensor</th>
                <th>Readings</th>
              </tr>
            </thead>
            <tbody>
              {history.map((item, idx) => (
                <tr key={idx} className={`row-${item.sensor}`}>
                  <td>{new Date(item._receivedAt).toLocaleString()}</td>
                  <td>
                    <span className={`sensor-badge badge-${item.sensor}`}>
                      {item.sensor.toUpperCase()}
                    </span>
                  </td>
                  <td className="values-cell">{formatValue(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
