import React from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSos } from '../context/SosContext';
import EmergencyFallback from './EmergencyFallback';

// Shows a running or failed SOS on every page except Home, which has its own card.
const SosOverlay = () => {
  const { pathname } = useLocation();
  const { token } = useAuth();
  const { countdown, sending, problem, coords, stopCountdown, resend, dismissProblem } = useSos();

  if (token && pathname === '/') return null;
  if (countdown === null && !sending && !problem) return null;

  return (
    <div role="alert" style={styles.box}>
      {countdown !== null && (
        <div style={styles.row}>
          <strong>Sending SOS in {countdown}s</strong>
          <button className="btn-danger btn-sm" onClick={stopCountdown}>Cancel</button>
        </div>
      )}
      {sending && <strong>Sending SOS…</strong>}
      {problem && <p style={styles.text}>{problem.text}</p>}
      {(sending || problem) && <EmergencyFallback coords={coords} />}
      {problem && !sending && (
        <div style={styles.row}>
          {token && <button className="btn-danger btn-sm" onClick={resend}>Try again</button>}
          <button className="btn-ghost btn-sm" onClick={dismissProblem}>Close</button>
        </div>
      )}
    </div>
  );
};

const styles = {
  box: {
    position: 'fixed', top: '10px', left: '50%', transform: 'translateX(-50%)', zIndex: 2000,
    width: 'calc(100% - 20px)', maxWidth: '440px', maxHeight: '80vh', overflowY: 'auto', padding: '14px 16px',
    background: '#FFF0F3', color: 'var(--color-primary)', border: '2px solid var(--color-accent)',
    borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', fontSize: 'var(--font-sm)'
  },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' },
  text: { fontWeight: '600', lineHeight: '1.5' }
};

export default SosOverlay;
