import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiShield, FiMail, FiAlertCircle } from 'react-icons/fi';
import { forgotPassword, resetPassword, errorMessage } from '../services/api';

const ForgotPassword = () => {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleForgot = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await forgotPassword({ email });
      setMessage(res.data.message);
      setStep(2);
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong'));
    }
    setLoading(false);
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await resetPassword({ email, code, newPassword });
      setStep(3);
    } catch (err) {
      setError(errorMessage(err, 'Invalid or expired reset code'));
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
                  {loading ? 'Sending...' : 'Send Reset Code'}
                </button>
              </form>
            </>
          )}

          {step === 2 && (
            <>
              <h2 style={styles.cardTitle}>Reset password</h2>
              <p style={styles.cardSub}>Enter the code and your new password</p>

              {error && <div className="alert alert-error"><FiAlertCircle size={14} />{error}</div>}

              {message && !error && <div className="alert alert-success">{message}</div>}

              <form onSubmit={handleReset}>
                <div className="input-group">
                  <label className="input-label" htmlFor="code">Reset code</label>
                  <input
                    id="code"
                    className="input-field"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="8 digit code from the SMS"
                    maxLength={8}
                    value={code}
                    onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
                    required
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">New password</label>
                  <input
                    className="input-field"
                    type="password"
                    placeholder="At least 8 characters"
                    minLength={8}
                    autoComplete="new-password"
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
