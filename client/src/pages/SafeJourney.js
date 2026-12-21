import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiNavigation, FiMapPin, FiClock, FiLock, FiCheckCircle } from 'react-icons/fi';
import { startJourney, arrivedSafely, getJourneyStatus, cancelJourney, updateUserLocation, errorMessage } from '../services/api';
import { getPosition } from '../utils/geolocation';
import { useSos } from '../context/SosContext';
import PinPrompt from '../components/PinPrompt';

const EMPTY_FORM = { destination: '', etaMinutes: '', safePin: '' };
const LOCATION_EVERY_MS = 2 * 60 * 1000;

const formatLeft = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours ? `${hours}h ` : ''}${minutes}m ${total % 60}s`;
};

const SafeJourney = () => {
  const { refresh: refreshSos } = useSos();
  const [journey, setJourney] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'failed'
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState(''); // clears itself when the connection is back
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [now, setNow] = useState(Date.now());

  const active = Boolean(journey?.active);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await getJourneyStatus();
      setJourney(res.data.journey);
      setStatus('ready');
      setStatusError('');
    } catch (err) {
      setStatus((prev) => (prev === 'ready' ? prev : 'failed'));
      setStatusError(errorMessage(err, 'Could not load your journey status'));
    }
  }, []);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  useEffect(() => {
    if (!active) return undefined;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(fetchStatus, 30000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
    };
  }, [active, fetchStatus]);

  // While this page is open, keep the last known location fresh for a possible alert.
  useEffect(() => {
    if (!active) return undefined;
    const save = async () => {
      const coords = await getPosition();
      if (coords) updateUserLocation(coords).catch((err) => console.warn('Location not saved', err.message));
    };
    save();
    const timer = setInterval(save, LOCATION_EVERY_MS);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  const handleStart = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await startJourney({ ...formData, etaMinutes: Number(formData.etaMinutes) });
      setJourney(res.data.journey);
      setNow(Date.now());
      setFormData(EMPTY_FORM);
      setMessage('Journey started!');
    } catch (err) {
      setError(errorMessage(err, 'Failed to start'));
      if (err.response?.data?.code === 'JOURNEY_ACTIVE') fetchStatus();
    }
    setBusy(false);
  };

  const ended = (text) => {
    setJourney(null);
    setCancelling(false);
    setPin('');
    setError('');
    setMessage(text);
    refreshSos();
  };

  const handleArrived = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await arrivedSafely({ pin });
      ended(res.data.message);
    } catch (err) {
      setError(errorMessage(err, 'Could not confirm your arrival. Please try again.'));
      setPin('');
    }
    setBusy(false);
  };

  const handleCancel = async (secret) => {
    try {
      const res = await cancelJourney({ secret });
      ended(res.data.message);
    } catch (err) {
      throw new Error(errorMessage(err, 'Could not cancel the journey. It is still active.'));
    }
  };

  const toEta = active ? new Date(journey.eta) - now : 0;
  const toAlert = active ? new Date(journey.escalateAt) - now : 0;
  const alerted = journey?.status === 'escalated';

  return (
    <div className="page" style={{ paddingBottom: '90px' }}>

      <div className="page-header">
        <Link to="/" className="page-header-back">
          <FiArrowLeft size={18} />
        </Link>
        <div className="page-header-info">
          <h1>Safe Journey</h1>
          <p>Auto-alert if you don't arrive</p>
        </div>
      </div>

      {message && <div className="alert alert-success"><FiCheckCircle size={14} />{message}</div>}
      {(error || statusError) && <div className="alert alert-error" role="alert">{error || statusError}</div>}

      {status === 'loading' ? (
        <p className="text-gray text-sm" role="status">Checking for an active journey…</p>
      ) : status === 'failed' ? (
        <div className="card">
          <p style={styles.hint}>We could not check whether you have an active journey. In an emergency, call 112.</p>
          <button className="btn-primary" onClick={() => { setStatusError(''); setStatus('loading'); fetchStatus(); }}>Try again</button>
        </div>
      ) : !active ? (
        <div className="card">
          <p className="card-title">Start a journey</p>
          <p style={styles.hint}>
            Set your destination and ETA. If you don't confirm arrival with your PIN, your trusted contacts will be alerted automatically.
          </p>
          <form onSubmit={handleStart}>
            <div className="input-group">
              <label className="input-label" htmlFor="destination">Destination</label>
              <div className="input-with-icon">
                <FiMapPin size={15} className="input-icon" />
                <input
                  id="destination"
                  className="input-field"
                  type="text"
                  placeholder="Where are you going?"
                  maxLength={100}
                  value={formData.destination}
                  onChange={e => setFormData({ ...formData, destination: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="input-group">
              <label className="input-label" htmlFor="eta">ETA (minutes)</label>
              <div className="input-with-icon">
                <FiClock size={15} className="input-icon" />
                <input
                  id="eta"
                  className="input-field"
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  placeholder="How long will it take?"
                  value={formData.etaMinutes}
                  onChange={e => setFormData({ ...formData, etaMinutes: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="input-group">
              <label className="input-label" htmlFor="safe-pin">Safety PIN (4 digits)</label>
              <div className="input-with-icon">
                <FiLock size={15} className="input-icon" />
                <input
                  id="safe-pin"
                  className="input-field"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  title="4 digits"
                  autoComplete="off"
                  placeholder="Only you know this"
                  maxLength={4}
                  value={formData.safePin}
                  onChange={e => setFormData({ ...formData, safePin: e.target.value.replace(/\D/g, '') })}
                  required
                />
              </div>
              <p style={styles.pinNote}>
                You'll enter this PIN to confirm arrival or to cancel. This ensures only you can mark yourself safe.
              </p>
            </div>
            <button type="submit" className="btn-primary" disabled={busy}>
              <FiNavigation size={16} />
              {busy ? 'Starting…' : 'Start Journey'}
            </button>
          </form>
        </div>
      ) : (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="section-label">{alerted ? 'Contacts are being alerted' : 'Journey in progress'}</p>
          <h3 style={styles.destination}>{journey.destination}</h3>

          {!alerted && (
            <div style={styles.timerBox}>
              <FiClock size={16} color="var(--color-accent)" />
              <span style={styles.timerVal}>{formatLeft(toEta > 0 ? toEta : toAlert)}</span>
              <span style={styles.timerLabel}>{toEta > 0 ? 'remaining' : 'until your contacts are alerted'}</span>
            </div>
          )}

          {!cancelling && (
            <form onSubmit={handleArrived} style={styles.pinBox}>
              <p style={styles.pinTitle}>{toEta > 0 ? 'Arrived already?' : 'Confirm arrival'}</p>
              <p style={styles.pinSub}>Enter your PIN to confirm you're safe.</p>
              <input
                className="input-field"
                type="password"
                inputMode="numeric"
                aria-label="Journey PIN"
                autoComplete="off"
                placeholder="PIN"
                maxLength={4}
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
                style={{ textAlign: 'center', letterSpacing: '12px', fontSize: '20px', marginBottom: '10px' }}
              />
              <button type="submit" className="btn-success" disabled={busy || pin.length !== 4}>
                <FiCheckCircle size={16} />
                {busy ? 'Confirming…' : 'Confirm Arrival'}
              </button>
            </form>
          )}

          <div className="divider" />
          {cancelling ? (
            <PinPrompt
              title="Cancel this journey?"
              hint="Enter your journey PIN or account password. Nobody will be alerted."
              confirmLabel="Cancel Journey"
              onConfirm={handleCancel}
              onClose={() => setCancelling(false)}
            />
          ) : (
            <button className="btn-danger btn-sm" onClick={() => setCancelling(true)}>
              Cancel Journey
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const styles = {
  hint: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginBottom: 'var(--space-md)',
    lineHeight: '1.5'
  },
  pinNote: {
    fontSize: 'var(--font-xs)',
    color: 'var(--color-gray)',
    marginTop: '4px'
  },
  destination: {
    fontSize: 'var(--font-xl)',
    fontWeight: '700',
    color: 'var(--color-primary)',
    margin: '8px 0 16px',
    overflowWrap: 'anywhere'
  },
  timerBox: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    background: '#FFF0F3',
    padding: '10px 20px',
    borderRadius: 'var(--radius-full)',
    marginBottom: 'var(--space-md)'
  },
  timerVal: {
    fontSize: 'var(--font-lg)',
    fontWeight: '800',
    color: 'var(--color-accent)'
  },
  timerLabel: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)'
  },
  pinBox: {
    background: 'var(--color-gray-lighter)',
    borderRadius: 'var(--radius-md)',
    padding: 'var(--space-md)',
    marginBottom: 'var(--space-md)',
    textAlign: 'left'
  },
  pinTitle: {
    fontWeight: '700',
    color: 'var(--color-primary)',
    marginBottom: '4px'
  },
  pinSub: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginBottom: 'var(--space-md)'
  }
};

export default SafeJourney;
