/*
 * ============================================================
 *  IoT Sensor Hub — Node.js Backend
 * ============================================================
 *  • Connects to Firebase RTDB via Server-Sent Events (SSE)
 *  • Pushes real-time updates to React frontend via WebSocket
 *  • Exposes REST endpoint GET /api/status
 *  • Maintains last 50 readings per sensor for sparkline charts
 * ============================================================
 */

require('dotenv').config();
const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const cors = require('cors');
const EventSource = require('eventsource');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// ───────────── Config ─────────────
const FIREBASE_DB_URL = process.env.FIREBASE_DB_URL || 'https://sensors-fc76e-default-rtdb.firebaseio.com';
const PORT = parseInt(process.env.PORT, 10) || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'iot-sensor-hub-secret-key-2024';
const MAX_HISTORY = 50;

// ───────────── Express + HTTP Server ─────────────
const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

// ───────────── WebSocket Server ─────────────
const wss = new WebSocketServer({ server });

// ───────────── State ─────────────
let sensorData = {
  status: { analog: false, digital: false, aht20: false, bmp280: false, busEnabled: false, lastUpdate: 0 },
  analog:  null,
  digital: null,
  aht20:   null,
  bmp280:  null,
};

const history = {
  analog:  [],
  digital: [],
  aht20:   [],
  bmp280:  [],
};

// ───────────── Helpers ─────────────
function addToHistory(sensor, data) {
  if (!data || typeof data !== 'object') return;
  const entry = { ...data, sensor, _receivedAt: Date.now() };
  history[sensor].push(entry);
  if (history[sensor].length > MAX_HISTORY) history[sensor].shift();

  // Persist to Firebase
  fetch(`${FIREBASE_DB_URL}/sensorHistory.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry)
  }).catch(err => console.error('Error saving history to Firebase:', err.message));
}

function broadcast(message) {
  const payload = JSON.stringify(message);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {          // WebSocket.OPEN
      client.send(payload);
    }
  });
}

// Deep-merge helper (one level deep)
function shallowMerge(target, source) {
  if (!source || typeof source !== 'object') return source;
  if (!target || typeof target !== 'object') return source;
  return { ...target, ...source };
}

// ───────────── Firebase SSE ─────────────
function connectFirebase() {
  const url = `${FIREBASE_DB_URL}/sensors.json`;
  console.log(`\n🔥 Connecting to Firebase SSE…`);
  console.log(`   ${url}\n`);

  const es = new EventSource(url);

  // ---- PUT event: full replacement at path ----
  es.addEventListener('put', (event) => {
    try {
      const { path, data } = JSON.parse(event.data);

      if (path === '/') {
        // Full snapshot
        if (data) {
          sensorData = {
            status:  data.status  || sensorData.status,
            analog:  data.analog  || sensorData.analog,
            digital: data.digital || sensorData.digital,
            aht20:   data.aht20   || sensorData.aht20,
            bmp280:  data.bmp280  || sensorData.bmp280,
          };
          ['analog', 'digital', 'aht20', 'bmp280'].forEach((key) => {
            if (data[key]) addToHistory(key, data[key]);
          });
        }
      } else {
        // Single-key update, e.g. path = "/analog"
        const key = path.replace(/^\//, '').split('/')[0];
        if (key in sensorData) {
          sensorData[key] = data;
          if (['analog', 'digital', 'aht20', 'bmp280'].includes(key) && data) {
            addToHistory(key, data);
          }
        }
      }

      console.log(`📨 PUT ${path}  →  modules: ${formatOnline()}`);
      broadcast({ type: 'update', data: sensorData, history });
    } catch (err) {
      console.error('Error processing PUT:', err.message);
    }
  });

  // ---- PATCH event: partial merge at path ----
  es.addEventListener('patch', (event) => {
    try {
      const { path, data } = JSON.parse(event.data);

      if (path === '/') {
        Object.keys(data).forEach((key) => {
          if (key in sensorData) {
            sensorData[key] = shallowMerge(sensorData[key], data[key]);
            if (['analog', 'digital', 'aht20', 'bmp280'].includes(key) && data[key]) {
              addToHistory(key, sensorData[key]);
            }
          }
        });
      } else {
        const key = path.replace(/^\//, '').split('/')[0];
        if (key in sensorData) {
          sensorData[key] = shallowMerge(sensorData[key], data);
          if (['analog', 'digital', 'aht20', 'bmp280'].includes(key)) {
            addToHistory(key, sensorData[key]);
          }
        }
      }

      console.log(`📨 PATCH ${path}  →  modules: ${formatOnline()}`);
      broadcast({ type: 'update', data: sensorData, history });
    } catch (err) {
      console.error('Error processing PATCH:', err.message);
    }
  });

  // ---- Keep-alive (Firebase sends these periodically) ----
  es.addEventListener('keep-alive', () => { /* heartbeat, ignore */ });

  es.onopen = () => console.log('✅ Firebase SSE connected\n');

  es.onerror = (err) => {
    console.error('❌ Firebase SSE error — will auto-reconnect');
    // The EventSource spec auto-reconnects
  };

  return es;
}

function formatOnline() {
  const s = sensorData.status;
  const tags = [];
  if (s.analog)  tags.push('TEMT6000');
  if (s.digital) tags.push('DHT22');
  if (s.aht20)   tags.push('AHT20');
  if (s.bmp280)  tags.push('BMP280');
  return tags.length ? tags.join(', ') : '(none)';
}

// ───────────── Middleware ─────────────
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(401);
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
}

// ───────────── REST API ─────────────
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const response = await fetch(`${FIREBASE_DB_URL}/users/${username}.json`);
    const userData = await response.json();
    if (!userData) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const validPassword = await bcrypt.compare(password, userData.passwordHash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login' });
  }
});

app.get('/api/history', authenticateToken, async (req, res) => {
  const { sensor, startDate, endDate } = req.query;
  try {
    const response = await fetch(`${FIREBASE_DB_URL}/sensorHistory.json`);
    const data = await response.json();
    if (!data) return res.json({ history: [] });
    
    let historyArr = Object.values(data).sort((a, b) => b._receivedAt - a._receivedAt);
    
    if (sensor && sensor !== 'all') {
      historyArr = historyArr.filter(item => item.sensor === sensor);
    }
    
    if (startDate) {
      const startMs = new Date(startDate).getTime();
      historyArr = historyArr.filter(item => item._receivedAt >= startMs);
    }
    
    if (endDate) {
      const endMs = new Date(endDate).getTime();
      historyArr = historyArr.filter(item => item._receivedAt <= endMs);
    }

    // Limit to latest 500 for performance on UI
    res.json({ history: historyArr.slice(0, 500) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

app.get('/api/status', authenticateToken, (_req, res) => {
  res.json({ data: sensorData, history });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), clients: wss.clients.size });
});

// ───────────── WebSocket Events ─────────────
wss.on('connection', (ws, req) => {
  // Validate token from query string ?token=...
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const token = url.searchParams.get('token');
  
  if (!token) {
    ws.close(1008, 'Token required');
    return;
  }
  
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      ws.close(1008, 'Invalid token');
      return;
    }
    
    const ip = req.socket.remoteAddress;
    console.log(`🌐 WebSocket client connected (${ip}) [user: ${user.username}] [total: ${wss.clients.size}]`);

    // Send current state immediately
    ws.send(JSON.stringify({ type: 'initial', data: sensorData, history }));

    ws.on('close', () => {
      console.log(`🌐 WebSocket client disconnected  [total: ${wss.clients.size}]`);
    });
  });
});

// ───────────── Start ─────────────
async function seedAdmin() {
  try {
    const hash = await bcrypt.hash('admin123', 10);
    await fetch(`${FIREBASE_DB_URL}/users/admin.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', passwordHash: hash })
    });
    console.log('✅ Admin user seeded (admin/admin123)');
  } catch (err) {
    console.error('Error seeding admin user:', err.message);
  }
}

seedAdmin();
connectFirebase();

server.listen(PORT, () => {
  console.log(`\n🚀 Server running on http://localhost:${PORT}`);
  console.log(`   WebSocket:     ws://localhost:${PORT}`);
  console.log(`   REST status:   http://localhost:${PORT}/api/status`);
  console.log(`   REST health:   http://localhost:${PORT}/api/health\n`);
});
