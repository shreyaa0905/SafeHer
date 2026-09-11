import React from 'react';
import { FiPhone } from 'react-icons/fi';

const NUMBERS = [
  { label: 'Police', number: '100' },
  { label: 'Ambulance', number: '108' },
  { label: 'Emergency', number: '112' },
  { label: 'Women', number: '1091' }
];

const EmergencyBar = () => {
  return (
    <div style={styles.bar}>
      {NUMBERS.map((item, i) => (
        <a
          key={item.number}
          href={`tel:${item.number}`}
          style={{
            ...styles.item,
            borderRight:
              i < NUMBERS.length - 1
                ? '1px solid var(--color-gray-light)'
                : 'none'
          }}
        >
          <div style={styles.iconBox}>
            <FiPhone size={13} color="var(--color-accent)" />
          </div>

          <span style={styles.number}>{item.number}</span>
          <span style={styles.label}>{item.label}</span>
        </a>
      ))}
    </div>
  );
};

const styles = {
  bar: {
    position: 'fixed',
    bottom: 0,
    left: 0,
    right: 0,
    background: 'var(--color-white)',
    borderTop: '1px solid var(--color-gray-light)',
    display: 'flex',
    alignItems: 'stretch',
    height: '64px',
    zIndex: 999,
    boxShadow: '0 -2px 12px rgba(0,0,0,0.06)'
  },

  item: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '2px',
    textDecoration: 'none',
    padding: '8px 4px',
    transition: 'background 0.15s'
  },

  iconBox: {
    width: '24px',
    height: '24px',
    borderRadius: '50%',
    background: '#FFF0F3',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },

  number: {
    fontSize: '12px',
    fontWeight: '800',
    color: 'var(--color-accent)',
    lineHeight: 1
  },

  label: {
    fontSize: '10px',
    color: 'var(--color-gray)',
    fontWeight: '500'
  }
};

export default EmergencyBar;