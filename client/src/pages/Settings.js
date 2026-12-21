import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft, FiUser, FiPhone,
  FiLogOut, FiChevronRight, FiBell
} from 'react-icons/fi';
import { getSettings, updateAlertNearby, updateSafetyPin, getSOSHistory, errorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';

const EMERGENCY = [
  { label: 'Police', number: '100' },
  { label: 'Ambulance', number: '108' },
  { label: 'Emergency', number: '112' },
  { label: 'Women Helpline', number: '1091' }
];

const STATUS_LABEL = { active: 'Active', safe: 'Marked safe', cancelled: 'Cancelled' };

const Settings = () => {
  const [alertNearby, setAlertNearby] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [pinForm, setPinForm] = useState({ pin: '', password: '' });
  const [history, setHistory] = useState([]);
  const [notice, setNotice] = useState(null); // { text, error }
  const [pinStatus, setPinStatus] = useState(null); // { text, error }: stays until the form is edited
  const [busy, setBusy] = useState(false);
  const { user, logoutUser } = useAuth();
  const navigate = useNavigate();

  const fail = (err, text) => setNotice({ text: errorMessage(err, text), error: true });

  useEffect(() => {
    getSettings().then((res) => {
      setAlertNearby(res.data.settings.alertNearby);
      setHasPin(res.data.settings.hasSafetyPin);
    }).catch((err) => fail(err, 'Could not load your settings'));
    getSOSHistory().then((res) => setHistory(res.data.incidents))
      .catch((err) => console.warn('Could not load the SOS history', err.message));
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const handleToggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const val = !alertNearby;
      await updateAlertNearby({ alertNearby: val });
      setAlertNearby(val);
      setNotice({ text: val ? 'Nearby users with the app open will be alerted during SOS' : 'Only trusted contacts will be alerted' });
    } catch (err) { fail(err, 'Failed to update'); }
    setBusy(false);
  };

  const handlePin = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setPinStatus(null);
    try {
      await updateSafetyPin(pinForm);
      setHasPin(true);
      setPinForm({ pin: '', password: '' });
      setPinStatus({ text: 'Safety PIN saved. Use it to cancel an SOS or mark yourself safe.' });
    } catch (err) {
      setPinStatus({ text: errorMessage(err, 'Could not save your PIN'), error: true });
    }
    setBusy(false);
  };

  const editPin = (field, value) => {
    setPinForm((form) => ({ ...form, [field]: value }));
    setPinStatus(null);
  };

  return (
    <div className="page" style={{ paddingBottom: '90px' }}>

      <div className="page-header">
        <Link to="/" className="page-header-back">
          <FiArrowLeft size={18} />
        </Link>
        <div className="page-header-info">
          <h1>Settings</h1>
        </div>
      </div>

      {notice && <div className={`alert ${notice.error ? 'alert-error' : 'alert-success'}`} role="status">{notice.text}</div>}

      {/* Profile */}
      <div className="card">
        <div style={styles.profileRow}>
          <div className="avatar" style={{ width: '48px', height: '48px', fontSize: '18px' }}>
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          <div style={{ flex: 1 }}>
            <p style={styles.profileName}>{user?.name}</p>
            <p style={styles.profileEmail}>{user?.email}</p>
          </div>
          <FiUser size={16} color="var(--color-gray)" />
        </div>
      </div>

      {/* Privacy */}
      <p className="section-label">Privacy & Safety</p>
      <div className="card">
        <div style={styles.settingRow}>
          <div style={styles.settingIcon}>
            <FiBell size={16} color="var(--color-accent)" />
          </div>
          <div style={styles.settingInfo}>
            <p style={styles.settingName}>Alert nearby users</p>
            <p style={styles.settingDesc}>
              SafeHer users within 5km who have the app open will see your approximate location when you trigger an SOS
            </p>
          </div>
          <button
            className={`toggle ${alertNearby ? 'on' : 'off'}`}
            role="switch"
            aria-checked={alertNearby}
            aria-label="Alert nearby users"
            onClick={handleToggle}
          >
            <div className="toggle-dot" />
          </button>
        </div>
      </div>

      <form className="card" onSubmit={handlePin}>
        <p style={styles.settingName}>Safety PIN</p>
        <p style={{ ...styles.settingDesc, marginBottom: '12px' }}>
          {hasPin ? 'Your PIN is set.' : 'No PIN set yet, so your account password is used.'} It is needed to cancel an SOS or mark yourself safe, so nobody else can do that on your phone.
        </p>
        <div className="input-group">
          <label htmlFor="safety-pin" style={styles.fieldLabel}>New 4-digit safety PIN</label>
          <input
            id="safety-pin" className="input-field" type="password" inputMode="numeric" pattern="[0-9]{4}" title="4 digits" maxLength={4}
            autoComplete="off" placeholder="4 digits" required
            value={pinForm.pin} onChange={e => editPin('pin', e.target.value.replace(/\D/g, ''))}
          />
        </div>
        <div className="input-group">
          <label htmlFor="pin-login-password" style={styles.fieldLabel}>Your login password (not the PIN)</label>
          <input
            id="pin-login-password" className="input-field" type="password" autoComplete="current-password"
            placeholder="The password you sign in with" required
            value={pinForm.password} onChange={e => editPin('password', e.target.value)}
          />
        </div>
        <button type="submit" className="btn-secondary" disabled={busy}>{busy ? 'Saving…' : hasPin ? 'Change PIN' : 'Set PIN'}</button>
        {pinStatus && (
          <div className={`alert ${pinStatus.error ? 'alert-error' : 'alert-success'}`} role={pinStatus.error ? 'alert' : 'status'} style={{ marginTop: '10px' }}>
            {pinStatus.text}
          </div>
        )}
      </form>

      {history.length > 0 && (
        <>
          <p className="section-label">Recent SOS alerts</p>
          <div className="card">
            {history.slice(0, 5).map((item) => (
              <div key={item.id} style={styles.emergencyRow}>
                <p style={{ ...styles.emergencyLabel, fontSize: 'var(--font-sm)' }}>
                  {new Date(item.triggeredAt).toLocaleString()}{item.type === 'journey' ? ' (Safe Journey)' : ''}
                </p>
                <span style={styles.settingDesc}>{STATUS_LABEL[item.status]}, {item.contactsAlerted}/{item.contactsTotal} messaged</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Emergency numbers */}
      <p className="section-label">Emergency Numbers</p>
      <div className="card">
        {EMERGENCY.map((item, i) => (
          <div key={item.number}>
            <div style={styles.emergencyRow}>
              <div style={styles.settingIcon}>
                <FiPhone size={14} color="var(--color-accent)" />
              </div>
              <p style={styles.emergencyLabel}>{item.label}</p>
              <a href={`tel:${item.number}`} style={styles.emergencyNum}>
                {item.number}
              </a>
              <FiChevronRight size={14} color="var(--color-gray)" />
            </div>
            {i < EMERGENCY.length - 1 && <div className="divider" style={{ margin: '0' }} />}
          </div>
        ))}
      </div>

      {/* Sign out */}
      <button
        className="btn-ghost"
        style={{ color: 'var(--color-accent)', borderColor: 'var(--color-accent)' }}
        onClick={() => { logoutUser(); navigate('/login'); }}
      >
        <FiLogOut size={16} />
        Sign Out
      </button>

    </div>
  );
};

const styles = {
  profileRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-md)'
  },
  profileName: {
    fontWeight: '700',
    fontSize: 'var(--font-md)',
    color: 'var(--color-primary)'
  },
  profileEmail: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginTop: '2px'
  },
  settingRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-md)'
  },
  settingIcon: {
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-sm)',
    background: '#FFF0F3',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  settingInfo: {
    flex: 1
  },
  settingName: {
    fontWeight: '600',
    fontSize: 'var(--font-md)',
    color: 'var(--color-primary)'
  },
  fieldLabel: {
    display: 'block',
    fontSize: 'var(--font-sm)',
    fontWeight: '600',
    color: 'var(--color-primary)',
    marginBottom: '4px'
  },
  settingDesc: {
    fontSize: 'var(--font-xs)',
    color: 'var(--color-gray)',
    marginTop: '2px',
    lineHeight: '1.4'
  },
  emergencyRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-md)',
    padding: '10px 0'
  },
  emergencyLabel: {
    flex: 1,
    fontWeight: '500',
    fontSize: 'var(--font-md)',
    color: 'var(--color-primary)'
  },
  emergencyNum: {
    fontWeight: '700',
    fontSize: 'var(--font-md)',
    color: 'var(--color-accent)',
    textDecoration: 'none'
  }
};

export default Settings;
