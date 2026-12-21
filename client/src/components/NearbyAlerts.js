import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSos } from '../context/SosContext';

const SHOW_FOR_MS = 15 * 60 * 1000;

// Receives "someone nearby needs help" while the app is open, and keeps the SOS
// status in step when it changes on another device.
const NearbyAlerts = () => {
  const { token } = useAuth();
  const { refresh } = useSos();
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    if (!token) return undefined;
    const socket = io(SERVER_URL, { auth: { token }, reconnectionDelayMax: 30000 });
    socket.on('sos:nearby', setAlert);
    ['sos:confirmed', 'sos:updated', 'sos:ended', 'sos:cancelled'].forEach((event) => socket.on(event, refresh));
    return () => {
      socket.disconnect();
      setAlert(null);
    };
  }, [token, refresh]);

  useEffect(() => {
    if (!alert) return undefined;
    const timer = setTimeout(() => setAlert(null), SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [alert]);

  if (!alert?.location) return null;
  const { latitude, longitude } = alert.location;
  return (
    <div role="alert" style={styles.box}>
      <strong>{alert.message}</strong>
      <p style={styles.text}>
        About {alert.distance}, at {new Date(alert.triggeredAt).toLocaleTimeString()}. Do not put yourself at risk: call 112 if you see an emergency.
      </p>
      <div style={styles.row}>
        <a href={`https://www.google.com/maps?q=${Number(latitude)},${Number(longitude)}`} target="_blank" rel="noopener noreferrer">Approximate area</a>
        <a href="tel:112">Call 112</a>
        <button className="btn-ghost btn-sm" onClick={() => setAlert(null)}>Close</button>
      </div>
    </div>
  );
};

const styles = {
  box: {
    position: 'fixed', bottom: '76px', left: '50%', transform: 'translateX(-50%)', zIndex: 1500,
    width: 'calc(100% - 20px)', maxWidth: '440px', padding: '14px 16px', background: '#FFFBEB',
    color: 'var(--color-primary)', border: '2px solid var(--color-warning)', borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-lg)', fontSize: 'var(--font-sm)'
  },
  text: { margin: '6px 0 10px', lineHeight: '1.5' },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }
};

export default NearbyAlerts;
