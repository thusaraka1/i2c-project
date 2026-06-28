import './Header.css';

export default function Header({ 
  connected, 
  lastUpdate, 
  onlineCount,
  isAuthenticated,
  activeTab,
  onTabChange,
  onLogout
}) {
  const timeStr = lastUpdate
    ? lastUpdate.toLocaleTimeString()
    : '—';

  return (
    <header className="header">
      <div className="header-left">
        <div className="header-logo">
          <span className="header-logo-icon">📡</span>
          <div>
            <h1 className="header-title">IoT Sensor Hub</h1>
            <p className="header-subtitle">Real-time monitoring dashboard</p>
          </div>
        </div>
        
        {isAuthenticated && (
          <nav className="header-tabs">
            <button 
              className={`tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => onTabChange('dashboard')}
            >
              Dashboard
            </button>
            <button 
              className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => onTabChange('history')}
            >
              History
            </button>
          </nav>
        )}
      </div>

      <div className="header-right">
        {isAuthenticated && (
          <>
            <div className="header-stat">
              <span className="header-stat-value">{onlineCount}</span>
              <span className="header-stat-label">Modules</span>
            </div>
            <div className="header-divider" />
            <div className="header-stat">
              <span className="header-stat-value header-stat-time">{timeStr}</span>
              <span className="header-stat-label">Last Update</span>
            </div>
            <div className="header-divider" />
            <div className={`header-connection ${connected ? 'online' : 'offline'}`}>
              <span className="header-connection-dot" />
              <span className="header-connection-text">
                {connected ? 'Live' : 'Offline'}
              </span>
            </div>
            <div className="header-divider" />
            <button className="logout-btn" onClick={onLogout}>Logout</button>
          </>
        )}
      </div>
    </header>
  );
}
