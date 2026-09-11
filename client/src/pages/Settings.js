import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft, FiUser, FiShield, FiPhone,
  FiLogOut, FiChevronRight, FiBell
} from 'react-icons/fi';
import { getSettings, updateAlertNearby } from '../services/api';
import { useAuth } from '../context/AuthContext';

const EMERGENCY = [
  { label: 'Police', number: '100' },
  { label: 'Ambulance', number: '108' },
  { label: 'Emergency', number: '112' },
  { label: 'Women Helpline', number: '1091' }
];

const Settings = () => {
  const [alertNearby, setAlertNearby] = useState(false);
  const [message, setMessage] = useState('');
  const { user, logoutUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => { fetchSettings(); }, []);

  const fetchSettings = async () => {
    try {
      const res = await getSettings();
      setAlertNearby(res.data.settings.alertNearby);
    } catch { }
  };

  const handleToggle = async () => {
    try {
      const val = !alertNearby;
      await updateAlertNearby({ alertNearby: val });
      setAlertNearby(val);
      setMessage(val ? 'Nearby users will be alerted during SOS' : 'Only trusted contacts will be alerted');
      setTimeout(() => setMessage(''), 3000);
    } catch { setMessage('Failed to update'); }
  };

  return (
    <div className="page">

      <div className="page-header">
        <Link to="/" className="page-header-back">
          <FiArrowLeft size={18} />
        </Link>
        <div className="page-header-info">
          <h1>Settings</h1>
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}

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
              SafeHer users within 5km will be notified when SOS is triggered
            </p>
          </div>
          <button
            className={`toggle ${alertNearby ? 'on' : 'off'}`}
            onClick={handleToggle}
          >
            <div className="toggle-dot" />
          </button>
        </div>
      </div>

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