import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiUsers, FiMap, FiNavigation, FiPhone,
  FiMessageSquare, FiSettings, FiAlertTriangle,
  FiShield, FiCheckCircle, FiLogOut
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useSos } from '../context/SosContext';
import { updateUserLocation, getSettings } from '../services/api';
import { getPosition } from '../utils/geolocation';
import PinPrompt from '../components/PinPrompt';
import EmergencyFallback from '../components/EmergencyFallback';

const QUICK_ACTIONS = [
  { to: '/contacts', label: 'Contacts', icon: FiUsers },
  { to: '/map', label: 'Danger Map', icon: FiMap },
  { to: '/journey', label: 'Safe Journey', icon: FiNavigation },
  { to: '/fakecall', label: 'Fake Call', icon: FiPhone },
  { to: '/chatbot', label: 'AI Chat', icon: FiMessageSquare },
  { to: '/settings', label: 'Settings', icon: FiSettings }
];

// Says what is actually known. "Sent" means accepted by the SMS provider,
// "delivered" means the carrier confirmed it.
const describeSos = (sos) => {
  const why = sos.type === 'journey' ? 'You did not confirm your arrival. ' : '';
  if (!sos.contactsTotal) return `${why}Nobody was messaged: you have no trusted contacts.`;
  if (sos.contactsPending) return `${why}Messages are being sent to your contacts.`;
  const delivered = sos.contactsDelivered ? ` Delivery confirmed for ${sos.contactsDelivered}.` : '';
  const missed = (sos.contacts || []).filter((c) => c.status === 'failed').map((c) => c.name);
  const failed = missed.length ? ` Not reached: ${missed.join(', ')}.` : '';
  return `${why}Alert sent to ${sos.contactsAlerted} of ${sos.contactsTotal} trusted contacts.${delivered}${failed}`;
};

// Says exactly what to type, so nobody is stuck looking for a PIN they never set
const pinHint = (hasPin, type) => {
  const journey = type === 'journey' ? ' Your journey PIN also works.' : '';
  if (hasPin === false) return `You have not set a safety PIN yet. Enter your login password.${journey} Your contacts will be told.`;
  return `Enter your safety PIN or login password.${journey} Your contacts will be told.`;
};

const Home = () => {
  const { user, logoutUser } = useAuth();
  const navigate = useNavigate();
  const { countdown, sending, sos, problem, coords, contactCount, start, stopCountdown, resend, finish } = useSos();
  const sosActive = Boolean(sos.active);
  const [confirm, setConfirm] = useState(null); // 'safe' | 'cancel'
  const [message, setMessage] = useState('');
  const [showAIMessage, setShowAIMessage] = useState(true);
  const [hasPin, setHasPin] = useState(null); // null until known

  useEffect(() => {
    const aiTimer = setTimeout(() => setShowAIMessage(false), 5000);
    // Saved as the last known location, in case a later SOS cannot get one
    getPosition().then((position) => position && updateUserLocation(position))
      .catch((error) => console.warn('Location not saved', error.message));
    return () => clearTimeout(aiTimer);
  }, []);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => { if (!sosActive) setConfirm(null); }, [sosActive]);

  // Checked each time the prompt opens, so a PIN set in Settings is picked up
  useEffect(() => {
    if (!confirm) return undefined;
    let live = true;
    getSettings().then((res) => { if (live) setHasPin(Boolean(res.data.settings.hasSafetyPin)); })
      .catch((error) => console.warn('Could not check the safety PIN', error.message));
    return () => { live = false; };
  }, [confirm]);

  const handleFinish = async (secret) => {
    setMessage(await finish(confirm, secret));
    setConfirm(null);
  };

  return (
    <div className="page" style={styles.page}>

      {/* Top bar */}
      <div style={styles.topBar}>
        <div>
          <p style={styles.greeting}>Good day,</p>
          <h2 style={styles.userName}>{user?.name?.split(' ')[0]}</h2>
        </div>
        <div style={styles.topActions}>
          <button
            onClick={() => navigate('/settings')}
            style={styles.topBtn}
          >
            <FiSettings size={16} />
            Settings
          </button>
          <button
            onClick={() => { logoutUser(); navigate('/login'); }}
            style={styles.topBtn}
          >
            <FiLogOut size={16} />
            Sign out
          </button>
        </div>
      </div>

      {/* Message */}
      {message && (
        <div className="alert alert-success" role="status">
          {message}
        </div>
      )}

      {/* SOS Card */}
      <div style={styles.sosCard}>
        <p className="section-label" style={{ marginBottom: '18px' }}>Emergency</p>

        {problem && <div className="alert alert-error" role="alert">{problem.text}</div>}
        {(sending || problem?.emergency || (sosActive && (sos.contactsFailed > 0 || !sos.contactsTotal))) && <EmergencyFallback coords={coords} />}

        {countdown !== null ? (
          <div style={styles.centeredCol}>
            <div style={styles.countdownRing}>
              <span style={styles.countdownNum}>{countdown}</span>
            </div>
            <p style={styles.sosDescription}>Sending SOS in {countdown}s</p>
            <button className="btn-danger btn-sm" onClick={stopCountdown}>
              Cancel
            </button>
          </div>
        ) : sending ? (
          <div style={styles.centeredCol} role="status">
            <div style={styles.sosActivePill}>
              <FiAlertTriangle size={14} />
              Sending SOS…
            </div>
            <p style={styles.sosDescription}>Keep the app open until this is confirmed.</p>
          </div>
        ) : sosActive ? (
          <div style={styles.centeredCol}>
            <div style={styles.sosActivePill}>
              <FiAlertTriangle size={14} />
              SOS Active
            </div>
            <p style={styles.sosDescription}>{describeSos(sos)}</p>
            {confirm ? (
              <PinPrompt
                key={confirm}
                title={confirm === 'safe' ? "Confirm you're safe" : 'Cancel this SOS?'}
                hint={pinHint(hasPin, sos.type)}
                confirmLabel={confirm === 'safe' ? "I'm Safe" : 'Cancel SOS'}
                onConfirm={handleFinish}
                onClose={() => setConfirm(null)}
              />
            ) : (
              <>
                <div style={styles.sosActions}>
                  <button className="btn-success" onClick={() => setConfirm('safe')}>I'm Safe</button>
                  <button className="btn-ghost" onClick={() => setConfirm('cancel')} style={{ fontSize: 'var(--font-sm)' }}>
                    Cancel SOS
                  </button>
                </div>
                <button className="btn-danger btn-sm" onClick={resend} style={{ marginTop: '12px' }}>
                  Send alert again
                </button>
              </>
            )}
          </div>
        ) : (
          <div style={styles.centeredCol}>
            <button onClick={start} style={styles.sosBtn}>SOS</button>
            <p style={styles.sosDescription}>Tap to send emergency alert</p>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <p className="section-label">Quick Actions</p>
      <div style={styles.grid}>
        {QUICK_ACTIONS.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} style={styles.gridItem}>
            <div style={styles.gridIconBox}>
              <Icon size={21} color="var(--color-accent)" strokeWidth={1.8} />
            </div>
            <span style={styles.gridLabel}>{label}</span>
          </Link>
        ))}
      </div>

      {/* Safety Status */}
      <div style={styles.safetyCard}>
        <div style={styles.safetyIconBox}>
          {sosActive
            ? <FiAlertTriangle size={22} color="var(--color-accent)" />
            : <FiShield size={22} color="var(--color-accent)" />
          }
        </div>
        <div style={styles.safetyContent}>
          <div style={styles.safetyTitleRow}>
            <h3 style={styles.safetyTitle}>
              {sosActive ? 'SOS is active' : contactCount === 0 ? 'Add a trusted contact' : contactCount ? "You're all set" : 'Trusted contacts'}
            </h3>
            {!sosActive && contactCount > 0 && <FiCheckCircle size={17} color="#35A36B" />}
          </div>
          <p style={styles.safetyText}>
            {sosActive
              ? describeSos(sos)
              : contactCount === 0
                ? 'You have no trusted contacts yet, so an SOS cannot message anyone.'
                : contactCount
                  ? 'Your trusted contacts are ready for emergencies.'
                  : 'Could not check your trusted contacts yet.'}
          </p>
          {!sosActive && (
            <Link to="/contacts" style={styles.safetyLink}>Manage contacts →</Link>
          )}
        </div>
      </div>

      {/* Floating AI */}
      <div style={styles.aiWidget}>
        {showAIMessage && (
          <div style={styles.aiPopup}>Hi! I'm your AI Assistant 👋</div>
        )}
        <Link to="/chatbot" style={styles.aiFloatingButton} aria-label="AI Assistant">
          <FiMessageSquare size={24} />
        </Link>
      </div>

    </div>
  );
};

const styles = {
  page: {
    paddingBottom: '160px'
  },
  topBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 'var(--space-lg)'
  },
  greeting: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginBottom: '2px'
  },
  userName: {
    fontSize: 'var(--font-xl)',
    fontWeight: '700',
    color: 'var(--color-primary)'
  },
  topActions: {
    display: 'flex',
    gap: '8px'
  },
  topBtn: {
    height: '38px',
    padding: '0 12px',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-gray-light)',
    background: 'var(--color-white)',
    color: 'var(--color-primary)',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '600',
    boxShadow: 'var(--shadow-sm)',
    width: 'auto'
  },
  sosCard: {
    background: 'var(--color-white)',
    borderRadius: 'var(--radius-xl)',
    padding: '26px var(--space-lg) 22px',
    border: '1px solid var(--color-gray-light)',
    boxShadow: 'var(--shadow-md)',
    marginBottom: 'var(--space-lg)',
    textAlign: 'center'
  },
  centeredCol: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center'
  },
  sosBtn: {
    width: '140px',
    height: '140px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    color: 'white',
    fontSize: '24px',
    fontWeight: '800',
    letterSpacing: '2px',
    border: '6px solid rgba(233,69,96,0.15)',
    boxShadow: '0 8px 32px rgba(233,69,96,0.35)',
    cursor: 'pointer',
    transition: 'transform 0.15s, box-shadow 0.15s'
  },
  countdownRing: {
    width: '140px',
    height: '140px',
    borderRadius: '50%',
    border: '4px solid var(--color-accent)',
    background: '#FFF0F3',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  countdownNum: {
    fontSize: '52px',
    fontWeight: '800',
    color: 'var(--color-accent)',
    lineHeight: 1
  },
  sosDescription: {
    color: 'var(--color-gray)',
    fontSize: 'var(--font-sm)',
    margin: '14px 0'
  },
  sosActivePill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    background: '#FFF0F3',
    color: 'var(--color-accent)',
    padding: '7px 16px',
    borderRadius: 'var(--radius-full)',
    fontWeight: '700',
    fontSize: 'var(--font-sm)'
  },
  sosActions: {
    display: 'flex',
    gap: '10px',
    width: '100%'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 'var(--space-sm)',
    marginBottom: 'var(--space-lg)'
  },
  gridItem: {
    background: 'var(--color-white)',
    borderRadius: 'var(--radius-lg)',
    padding: '18px 10px',
    minHeight: '82px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--space-sm)',
    textDecoration: 'none',
    border: '1px solid var(--color-gray-light)',
    transition: 'box-shadow 0.15s'
  },
  gridIconBox: {
    width: '46px',
    height: '46px',
    borderRadius: 'var(--radius-md)',
    background: '#FFF0F3',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  gridLabel: {
    fontSize: '12px',
    fontWeight: '600',
    color: 'var(--color-primary)',
    textAlign: 'center',
    lineHeight: '1.3'
  },
  safetyCard: {
    background: 'var(--color-white)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-gray-light)',
    padding: '18px',
    display: 'flex',
    alignItems: 'flex-start',
    gap: '14px',
    boxShadow: 'var(--shadow-sm)'
  },
  safetyIconBox: {
    width: '46px',
    height: '46px',
    minWidth: '46px',
    borderRadius: 'var(--radius-md)',
    background: '#FFF0F3',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  safetyContent: {
    flex: 1,
    minWidth: 0
  },
  safetyTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    marginBottom: '5px'
  },
  safetyTitle: {
    margin: 0,
    fontSize: '14px',
    fontWeight: '700',
    color: 'var(--color-primary)'
  },
  safetyText: {
    margin: 0,
    color: 'var(--color-gray)',
    fontSize: '12px',
    lineHeight: '1.5'
  },
  safetyLink: {
    display: 'inline-block',
    marginTop: '8px',
    color: 'var(--color-accent)',
    fontSize: '12px',
    fontWeight: '600',
    textDecoration: 'none'
  },
  aiWidget: {
    position: 'fixed',
    bottom: '80px', // clear of the emergency number bar
    right: '24px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '10px',
    zIndex: 1000
  },
  aiPopup: {
    background: 'var(--color-white)',
    color: 'var(--color-primary)',
    padding: '10px 14px',
    borderRadius: '12px',
    border: '1px solid var(--color-gray-light)',
    boxShadow: '0 4px 16px rgba(0,0,0,0.10)',
    fontSize: '13px',
    fontWeight: '600',
    whiteSpace: 'nowrap'
  },
  aiFloatingButton: {
    width: '60px',
    height: '60px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textDecoration: 'none',
    boxShadow: '0 6px 20px rgba(233,69,96,0.35)',
    transition: 'transform 0.2s, box-shadow 0.2s'
  }
};

export default Home;
