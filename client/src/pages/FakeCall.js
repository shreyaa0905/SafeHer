import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiPhone, FiPhoneOff, FiPhoneCall, FiInfo } from 'react-icons/fi';
import { initiateFakeCall } from '../services/api';

const FakeCall = () => {
  const [callerName, setCallerName] = useState('Mom');
  const [delay, setDelay] = useState(5);
  const [calling, setCalling] = useState(false);
  const [incoming, setIncoming] = useState(false);
  const [answered, setAnswered] = useState(false);

  const handleInitiate = async () => {
    try {
      await initiateFakeCall({ callerName, delaySeconds: delay });
      setCalling(true);
      setTimeout(() => { setCalling(false); setIncoming(true); }, delay * 1000);
    } catch { }
  };

  if (answered) {
    return (
      <div style={styles.callScreen}>
        <div style={styles.callScreenInner}>
          <p style={styles.callStatus}>On a call</p>
          <div style={styles.callerCircle}>{callerName.charAt(0).toUpperCase()}</div>
          <h2 style={styles.callerName}>{callerName}</h2>
          <p style={styles.callerSub}>Mobile · Connected</p>
          <button
            onClick={() => setAnswered(false)}
            style={styles.endBtn}
          >
            <FiPhoneOff size={22} />
          </button>
        </div>
      </div>
    );
  }

  if (incoming) {
    return (
      <div style={styles.callScreen}>
        <div style={styles.callScreenInner}>
          <p style={styles.callStatus}>Incoming call</p>
          <div style={styles.callerCircle}>{callerName.charAt(0).toUpperCase()}</div>
          <h2 style={styles.callerName}>{callerName}</h2>
          <p style={styles.callerSub}>Mobile</p>
          <div style={styles.callBtns}>
            <div style={styles.callBtnWrap}>
              <button onClick={() => setIncoming(false)} style={styles.declineBtn}>
                <FiPhoneOff size={22} />
              </button>
              <p style={styles.callBtnLabel}>Decline</p>
            </div>
            <div style={styles.callBtnWrap}>
              <button onClick={() => { setIncoming(false); setAnswered(true); }} style={styles.acceptBtn}>
                <FiPhone size={22} />
              </button>
              <p style={styles.callBtnLabel}>Answer</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">

      <div className="page-header">
        <Link to="/" className="page-header-back">
          <FiArrowLeft size={18} />
        </Link>
        <div className="page-header-info">
          <h1>Fake Call</h1>
          <p>Simulate an incoming call</p>
        </div>
      </div>

      <div className="card">
        <div className="input-group">
          <label className="input-label">Caller name</label>
          <div className="input-with-icon">
            <FiPhone size={15} className="input-icon" />
            <input
              className="input-field"
              type="text"
              placeholder="e.g. Mom, Sister, Friend"
              value={callerName}
              onChange={e => setCallerName(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginBottom: 'var(--space-md)' }}>
          <label className="input-label">
            Delay — call comes in after <strong style={{ color: 'var(--color-accent)' }}>{delay} seconds</strong>
          </label>
          <input
            type="range"
            min="3"
            max="30"
            value={delay}
            onChange={e => setDelay(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--color-accent)', marginTop: '8px' }}
          />
        </div>

        {calling ? (
          <div style={styles.waitRow}>
            <div style={styles.waitDot} />
            <p style={{ fontSize: 'var(--font-sm)', color: 'var(--color-accent)', fontWeight: '600' }}>
              Call coming in {delay} seconds...
            </p>
          </div>
        ) : (
          <button onClick={handleInitiate} className="btn-primary">
            <FiPhoneCall size={16} />
            Initiate Fake Call
          </button>
        )}
      </div>

      <div style={styles.infoBox}>
        <FiInfo size={16} color="var(--color-gray)" style={{ flexShrink: 0, marginTop: '2px' }} />
        <p style={{ fontSize: 'var(--font-sm)', color: 'var(--color-gray)', lineHeight: '1.5' }}>
          Set a delay, tap initiate, then put your phone away. Answer naturally when the call comes in and use it as an excuse to leave the situation.
        </p>
      </div>

    </div>
  );
};

const styles = {
  waitRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-sm)',
    padding: 'var(--space-md)',
    background: '#FFF0F3',
    borderRadius: 'var(--radius-md)'
  },
  waitDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    flexShrink: 0
  },
  infoBox: {
    display: 'flex',
    gap: 'var(--space-sm)',
    padding: 'var(--space-md)',
    background: 'var(--color-gray-lighter)',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-gray-light)'
  },
  callScreen: {
  minHeight: 'calc(100vh - 64px)',
  background: '#0F0F1A',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center'
},
  callScreenInner: {
    textAlign: 'center',
    padding: '40px 20px',
    width: '100%',
    maxWidth: '360px'
  },
  callStatus: {
    color: '#9CA3AF',
    fontSize: 'var(--font-sm)',
    marginBottom: 'var(--space-xl)'
  },
  callerCircle: {
    width: '96px',
    height: '96px',
    borderRadius: '50%',
    background: 'var(--color-accent)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '36px',
    fontWeight: '700',
    color: 'white',
    margin: '0 auto var(--space-md)'
  },
  callerName: {
    color: 'white',
    fontSize: '28px',
    fontWeight: '700',
    marginBottom: '6px'
  },
  callerSub: {
    color: '#6B7280',
    fontSize: 'var(--font-sm)',
    marginBottom: '48px'
  },
  callBtns: {
    display: 'flex',
    justifyContent: 'center',
    gap: '64px'
  },
  callBtnWrap: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '10px'
  },
  callBtnLabel: {
    color: 'white',
    fontSize: 'var(--font-sm)'
  },
  declineBtn: {
    width: '64px',
    height: '64px',
    borderRadius: '50%',
    background: '#E94560',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    cursor: 'pointer'
  },
  acceptBtn: {
    width: '64px',
    height: '64px',
    borderRadius: '50%',
    background: '#059669',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    cursor: 'pointer'
  },
  endBtn: {
    width: '64px',
    height: '64px',
    borderRadius: '50%',
    background: '#E94560',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    cursor: 'pointer',
    margin: '48px auto 0'
  }
};

export default FakeCall;