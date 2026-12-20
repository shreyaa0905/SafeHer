import React from 'react';
import { FiPhone, FiMessageSquare } from 'react-icons/fi';
import { readJSON } from '../utils/storage';

// Works without our server: calls and texts go through the phone itself.
const EmergencyFallback = ({ coords }) => {
  const stored = readJSON('contacts', []);
  const contacts = Array.isArray(stored) ? stored.filter((c) => c?.phone) : [];
  const where = coords ? ` My location: https://www.google.com/maps?q=${coords.latitude},${coords.longitude}` : '';
  const body = encodeURIComponent(`EMERGENCY! I need help. Please call me or send help now.${where}`);

  return (
    <div style={styles.box}>
      <a href="tel:112" style={styles.call}><FiPhone size={16} /> Call 112 now</a>
      {contacts.map((c) => (
        <a key={c.phone} href={`sms:${c.phone}?&body=${body}`} style={styles.text}>
          <FiMessageSquare size={14} /> Text {c.name}
        </a>
      ))}
    </div>
  );
};

const link = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '12px',
  borderRadius: 'var(--radius-md)', textDecoration: 'none', fontWeight: '700', fontSize: 'var(--font-sm)'
};
const styles = {
  box: { display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', margin: '10px 0' },
  call: { ...link, background: 'var(--color-accent)', color: 'white' },
  text: { ...link, background: 'var(--color-white)', color: 'var(--color-primary)', border: '1px solid var(--color-gray-light)' }
};

export default EmergencyFallback;
