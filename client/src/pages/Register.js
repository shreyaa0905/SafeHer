import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiShield, FiMail, FiLock, FiUser, FiPhone, FiAlertCircle } from 'react-icons/fi';
import { register, errorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';

const Register = () => {
  const [formData, setFormData] = useState({ name: '', email: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { loginUser } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await register(formData);
      loginUser(res.data.user, res.data.token);
      navigate('/');
    } catch (err) {
      setError(errorMessage(err, 'Registration failed. Please try again.'));
      setLoading(false);
    }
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
          <p style={styles.brandSub}>Join thousands staying safe</p>
        </div>

        {/* Card */}
        <div className="card" style={{ padding: '28px 24px' }}>
          <h2 style={styles.cardTitle}>Create account</h2>
          <p style={styles.cardSub}>Get started in seconds</p>

          {error && (
            <div className="alert alert-error" role="alert">
              <FiAlertCircle size={14} />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label className="input-label" htmlFor="name">Full name</label>
              <div className="input-with-icon">
                <FiUser size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="text"
                  id="name"
                  name="name"
                  placeholder="Your full name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="email">Email</label>
              <div className="input-with-icon">
                <FiMail size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="email"
                  id="email"
                  name="email"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="phone">Phone number</label>
              <div className="input-with-icon">
                <FiPhone size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="tel"
                  id="phone"
                  name="phone"
                  placeholder="+91 98765 43210"
                  value={formData.phone}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="password">Password</label>
              <div className="input-with-icon">
                <FiLock size={15} className="input-icon" />
                <input
                  className="input-field"
                  type="password"
                  id="password"
                  name="password"
                  placeholder="At least 8 characters"
                  minLength={8}
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        </div>

        <p style={styles.switchText}>
          Already have an account?{' '}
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
  brandSub: {
    fontSize: 'var(--font-sm)',
    color: 'var(--color-gray)',
    marginTop: 'var(--space-xs)'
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

export default Register;
