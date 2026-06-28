import { useState } from 'react';
import { ref, get } from 'firebase/database';
import { db } from '../firebase';
import bcrypt from 'bcryptjs';
import './LoginPage.css';

export default function LoginPage({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Fetch user credentials directly from Firebase RTDB
      const userRef = ref(db, `users/${username}`);
      const snapshot = await get(userRef);
      const userData = snapshot.val();

      if (!userData) {
        setError('Invalid credentials');
        setLoading(false);
        return;
      }

      const validPassword = await bcrypt.compare(password, userData.passwordHash);
      if (!validPassword) {
        setError('Invalid credentials');
        setLoading(false);
        return;
      }

      // Generate a simple auth token (base64 encoded payload)
      const token = btoa(JSON.stringify({
        username,
        exp: Date.now() + 24 * 60 * 60 * 1000
      }));

      onLogin(token);
    } catch (err) {
      setError('Network error. Check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <span className="login-icon">📡</span>
          <h1>Sensor Hub</h1>
          <p>Login to access the dashboard</p>
        </div>
        
        <form onSubmit={handleSubmit} className="login-form">
          {error && <div className="login-error">{error}</div>}
          
          <div className="input-group">
            <input 
              type="text" 
              id="username"
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
              placeholder=" "
              required 
            />
            <label htmlFor="username">Username</label>
          </div>
          
          <div className="input-group">
            <input 
              type="password" 
              id="password"
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              placeholder=" "
              required 
            />
            <label htmlFor="password">Password</label>
          </div>
          
          <button type="submit" className="login-button" disabled={loading}>
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
