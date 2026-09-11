import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiNavigation, FiMapPin, FiClock, FiLock, FiCheckCircle } from 'react-icons/fi';
import { startJourney, arrivedSafely, getJourneyStatus, cancelJourney } from '../services/api';

const SafeJourney = () => {
  const [journey, setJourney] = useState(null);
  const [formData, setFormData] = useState({ destination: '', etaMinutes: '', safePin: '' });
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [timeLeft, setTimeLeft] = useState(null);

  useEffect(() => { fetchStatus(); }, []);

  useEffect(() => {
    if (journey?.active && journey?.eta) {
      const interval = setInterval(() => {
        const diff = new Date(journey.eta) - new Date();
        if (diff <= 0) {
          setShowPin(true);
          setTimeLeft(null);
          clearInterval(interval);
        } else {
          const m = Math.floor(diff / 60000);
          const s = Math.floor((diff % 60000) / 1000);
          setTimeLeft(`${m}m ${s}s`);
        }
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [journey]);

  const fetchStatus = async () => {
    try {
      const res = await getJourneyStatus();
      setJourney(res.data.journey);
    } catch { }
  };

  const handleStart = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await startJourney(formData);
      setMessage('Journey started!');
      fetchStatus();
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start');
    }
  };

  const handleArrived = async () => {
    setError('');
    try {
      await arrivedSafely({ pin });
      setMessage('Arrival confirmed!');
      setShowPin(false);
      setPin('');
      setJourney(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Incorrect PIN');
    }
  };

  const handleCancel = async () => {
    try {
      await cancelJourney();
      setJourney(null);
      setShowPin(false);
    } catch { }
  };

  return (
    <div className="page">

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
      {error && <div className="alert alert-error">{error}</div>}

      {!journey?.active ? (
        <div className="card">
          <p className="card-title">Start a journey</p>
          <p style={styles.hint}>
            Set your destination and ETA. If you don't confirm arrival with your PIN, your trusted contacts will be alerted automatically.
          </p>
          <form onSubmit={handleStart}>
            <div className="input-group">
              <label className="input-label">Destination</label>
              <div className="input-with-icon">
                <FiMapPin size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="text"
                  placeholder="Where are you going?"
                  value={formData.destination}
                  onChange={e => setFormData({ ...formData, destination: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="input-group">
              <label className="input-label">ETA (minutes)</label>
              <div className="input-with-icon">
                <FiClock size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="number"
                  placeholder="How long will it take?"
                  value={formData.etaMinutes}
                  onChange={e => setFormData({ ...formData, etaMinutes: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="input-group">
              <label className="input-label">Safety PIN (4 digits)</label>
              <div className="input-with-icon">
                <FiLock size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="password"
                  placeholder="Only you know this"
                  maxLength={4}
                  value={formData.safePin}
                  onChange={e => setFormData({ ...formData, safePin: e.target.value })}
                  required
                />
              </div>
              <p style={styles.pinNote}>
                You'll enter this PIN to confirm arrival. This ensures only you can mark yourself safe.
              </p>
            </div>
            <button type="submit" className="btn-primary">
              <FiNavigation size={16} />
              Start Journey
            </button>
          </form>
        </div>
      ) : (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="section-label">Journey in progress</p>
          <h3 style={styles.destination}>{journey.destination}</h3>

          {timeLeft && (
            <div style={styles.timerBox}>
              <FiClock size={16} color="var(--color-accent)" />
              <span style={styles.timerVal}>{timeLeft}</span>
              <span style={styles.timerLabel}>remaining</span>
            </div>
          )}

          {showPin && (
            <div style={styles.pinBox}>
              <p style={styles.pinTitle}>Confirm arrival</p>
              <p style={styles.pinSub}>Enter your PIN to confirm you're safe. You have 5 minutes.</p>
              <input
                className="input-field"
                type="password"
                placeholder="PIN"
                maxLength={4}
                value={pin}
                onChange={e => setPin(e.target.value)}
                style={{ textAlign: 'center', letterSpacing: '12px', fontSize: '20px', marginBottom: '10px' }}
              />
              <button className="btn-success" onClick={handleArrived}>
                <FiCheckCircle size={16} />
                Confirm Arrival
              </button>
            </div>
          )}

          <div className="divider" />
          <button className="btn-danger btn-sm" onClick={handleCancel}>
            Cancel Journey
          </button>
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
    margin: '8px 0 16px'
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