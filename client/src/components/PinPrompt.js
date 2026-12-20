import React, { useState } from 'react';

// Asks for the PIN or password before an alert or journey can be called off.
const PinPrompt = ({ title, hint = 'Enter your safety PIN or account password.', confirmLabel, onConfirm, onClose }) => {
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!secret || busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(secret);
    } catch (err) {
      setError(err.message);
      setSecret('');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={styles.box}>
      <p style={styles.title}>{title}</p>
      <p style={styles.hint}>{hint}</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <input
        className="input-field"
        type="password"
        aria-label="PIN or password"
        autoComplete="off"
        autoFocus
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
      />
      <div style={styles.row}>
        <button type="submit" className="btn-success" disabled={busy || !secret}>{busy ? 'Checking…' : confirmLabel}</button>
        <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>Back</button>
      </div>
    </form>
  );
};

const styles = {
  box: { width: '100%', textAlign: 'left', marginTop: '12px' },
  title: { fontWeight: '700', color: 'var(--color-primary)', marginBottom: '4px' },
  hint: { fontSize: 'var(--font-sm)', color: 'var(--color-gray)', marginBottom: '10px' },
  row: { display: 'flex', gap: '10px', marginTop: '10px' }
};

export default PinPrompt;
