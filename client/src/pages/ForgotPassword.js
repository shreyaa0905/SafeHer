import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiShield, FiMail, FiArrowLeft, FiAlertCircle } from 'react-icons/fi';
import { forgotPassword, resetPassword } from '../services/api';

const ForgotPassword = () => {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleForgot = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await forgotPassword({ email });
      setResetToken(res.data.resetToken);
      setMessage('Reset token generated! In production this would be emailed to you.');
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong');
    }
    setLoading(false);
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await resetPassword({ resetToken: tokenInput, newPassword });
      setMessage('Password reset successful!');
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired token');
    }
    setLoading(false);
  };

  return (
    <div style={styles.page}>
      <div style={styles.inner}>

        {/* Brand */}
        <div style={styles.brand}>
          <div style={styles.logoMark}>
            <FiShield size={26} color="white" strokeWidth={2} />
          </div>
          <h1 style={styles.brandName}>SafeHer</h1>
        </div>

        <div className="card" style={{ padding: '28px 24px' }}>

          {step === 1 && (
            <>
              <h2 style={styles.cardTitle}>Forgot password</h2>
              <p style={styles.cardSub}>Enter your email to reset your password</p>

              {error && <div className="alert alert-error"><FiAlertCircle size={14} />{error}</div>}
              {message && <div className="alert alert-success">{message}</div>}

              <form onSubmit={handleForgot}>
                <div className="input-group">
                  <label className="input-label">Email</label>
                  <div className="input-with-icon">
                    <FiMail size={15} className="input-icon" />
                    <input
                      className="input-field"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="btn-primary" disabled={loading}>
                  {loading ? 'Sending...' : 'Send Reset Token'}
                </button>
              </form>
            </>
          )}

          {step === 2 && (
            <>
              <h2 style={styles.cardTitle}>Reset password</h2>
              <p style={styles.cardSub}>Enter your reset token and new password</p>

              {error && <div className="alert alert-error"><FiAlertCircle size={14} />{error}</div>}

              {/* Show token for demo purposes */}
              <div style={styles.tokenBox}>
                <p style={styles.tokenLabel}>Your reset token (demo):</p>
                <p style={styles.tokenValue}>{resetToken}</p>
              </div>

              <form onSubmit={handleReset}>
                <div className="input-group">
                  <label className="input-label">Reset token</label>
                  <input
                    className="input-field"
                    type="text"
                    placeholder="Paste your reset token"
                    value={tokenInput}
                    onChange={e => setTokenInput(e.target.value)}
                    required
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">New password</label>
                  <input
                    className="input-field"
                    type="password"
                    placeholder="Enter new password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="btn-primary" disabled={loading}>
                  {loading ? 'Resetting...' : 'Reset Password'}
                </button>
              </form>
            </>
          )}

          {step === 3 && (
            <div style={{ textAlign: 'center' }}>
              <h2 style={styles.cardTitle}>Password reset! ✅</h2>
              <p style={styles.cardSub}>Your password has been successfully reset.</p>
              <Link to="/login" className="btn-primary" style={{ display: 'block', marginTop: '16px', textDecoration: 'none', padding: '13px', borderRadius: '12px', background: 'var(--color-accent)', color: 'white', fontWeight: '600' }}>
                Back to Sign In
              </Link>
            </div>
          )}

        </div>

        <p style={styles.switchText}>
          Remember your password?{' '}
          <Link to="/login" style={styles.link}>Sign in</Link>
        </p>

      </div>
    </div>
  );
};

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--color-bg)',
    padding: 'var(--space-md)'
  },
  inner: {
    width: '100%',
    maxWidth: '420px'
  },
  brand: {
    textAlign: 'center',
    marginBottom: 'var(--space-xl)'
  },
  logoMark: {
    width: '60px',
    height: '60px',
    borderRadius: '16px',
    background: 'var(--color-accent)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto 14px',
    boxShadow: '0 4px 16px rgba(233,69,96,0.3)'
  },
  brandName: {
    fontSize: '26px',
    fontWeight: '800',
    color: 'var(--color-primary)',
    letterSpacing: '-0.5px'
  },
  cardTitle: {
    fontSize: 'var(--font-lg)',
    fontWeight: '700',
    color: 'var(--color-primary)'
  },
  cardSub: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginBottom: 'var(--space-md)',
    marginTop: '2px'
  },
  tokenBox: {
    background: 'var(--color-gray-lighter)',
    border: '1px solid var(--color-gray-light)',
    borderRadius: 'var(--radius-md)',
    padding: 'var(--space-md)',
    marginBottom: 'var(--space-md)'
  },
  tokenLabel: {
    fontSize: 'var(--font-xs)',
    color: 'var(--color-gray)',
    marginBottom: '4px',
    fontWeight: '600'
  },
  tokenValue: {
    fontSize: 'var(--font-xs)',
    color: 'var(--color-primary)',
    fontWeight: '600',
    wordBreak: 'break-all'
  },
  switchText: {
    textAlign: 'center',
    marginTop: 'var(--space-md)',
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)'
  },
  link: {
    color: 'var(--color-accent)',
    fontWeight: '600',
    textDecoration: 'none'
  }
};

export default ForgotPassword;