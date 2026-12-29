import React from 'react';
import { FiCpu, FiThumbsUp, FiFlag, FiTrash2, FiAlertTriangle } from 'react-icons/fi';

// Pieces of the danger map that hold no map code, so they can be tested on their own.

// Adds reports that are not in the list yet (by id), keeping the existing order.
export const mergeReports = (prev, incoming) => {
  const known = new Set(prev.map((r) => r._id));
  return [...prev, ...incoming.filter((r) => !known.has(r._id))];
};

// The AI suggestion is advice: it is labelled, and only the user's click changes the category.
export const SuggestionBox = ({ suggestion, currentCategory, onUse, onDismiss }) => (
  <div className="alert" role="status" aria-label="AI suggestion" style={styles.box}>
    <p style={styles.title}><FiCpu size={13} /> AI suggestion (check before you use it)</p>
    <p style={styles.text}>
      Category: <strong>{suggestion.category}</strong>
      {suggestion.confidence ? ` (${suggestion.confidence} confidence)` : ''}
    </p>
    <div style={styles.row}>
      {suggestion.category !== currentCategory && (
        <button type="button" style={styles.small} onClick={onUse}>Use this category</button>
      )}
      <button type="button" style={styles.smallGhost} onClick={onDismiss}>Dismiss</button>
    </div>
  </div>
);

export const DuplicateNotice = ({ existing, onAgree, onCancel }) => (
  <div className="alert" role="alert" style={styles.box}>
    <p style={styles.title}>A similar report already exists here</p>
    <p style={styles.text}><strong>{existing.category}</strong>: {existing.description}</p>
    <div style={styles.row}>
      {!existing.isMine && (
        <button type="button" style={styles.small} onClick={onAgree} disabled={existing.hasUpvoted}>
          <FiThumbsUp size={11} /> {existing.hasUpvoted ? 'You agreed' : 'Agree with it'}
        </button>
      )}
      <button type="button" style={styles.smallGhost} onClick={onCancel}>Close</button>
    </div>
  </div>
);

const KINDS = { phone: 'a phone number', email: 'an email address', link: 'a link' };

export const PersonalDataNotice = ({ found, onConfirm, onEdit }) => (
  <div className="alert" role="alert" style={styles.box}>
    <p style={styles.title}><FiAlertTriangle size={13} /> Reports are public</p>
    <p style={styles.text}>
      Your report seems to contain {found.map((k) => KINDS[k] || k).join(' and ')}. Please remove personal
      details. If you post anyway, they are hidden from other people.
    </p>
    <div style={styles.row}>
      <button type="button" style={styles.smallGhost} onClick={onEdit}>Edit report</button>
      <button type="button" style={styles.small} onClick={onConfirm}>Post anyway</button>
    </div>
  </div>
);

// Buttons in a report's map popup.
export const ReportActions = ({ report, onUpvote, onFlag, onDelete }) => (
  <div style={styles.row}>
    <button onClick={() => onUpvote(report._id)} style={styles.small} disabled={report.hasUpvoted}>
      <FiThumbsUp size={11} /> {report.upvotes} agree
    </button>
    {report.isMine ? (
      <button onClick={() => onDelete(report._id)} style={styles.smallGhost} aria-label="Delete my report">
        <FiTrash2 size={11} /> Delete
      </button>
    ) : (
      <button
        onClick={() => onFlag(report._id)}
        style={styles.smallGhost}
        disabled={report.hasFlagged}
        aria-label={report.hasFlagged ? 'You flagged this report' : 'Flag this report as wrong or abusive'}
      >
        <FiFlag size={11} /> {report.hasFlagged ? 'Flagged' : 'Flag'}
      </button>
    )}
  </div>
);

const styles = {
  box: { background: 'var(--color-gray-lighter)', color: 'var(--color-dark, #1F2937)', marginBottom: 'var(--space-md)' },
  title: { fontWeight: 700, fontSize: 'var(--font-sm)', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' },
  text: { fontSize: 'var(--font-sm)', marginBottom: '8px' },
  row: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' },
  small: {
    display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#FFF0F3', color: 'var(--color-accent)',
    border: 'none', padding: '4px 10px', borderRadius: 'var(--radius-sm)', fontSize: '12px', fontWeight: 600,
    cursor: 'pointer', width: 'auto'
  },
  smallGhost: {
    display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'transparent', color: 'var(--color-gray)',
    border: '1px solid var(--color-gray-light)', padding: '4px 10px', borderRadius: 'var(--radius-sm)', fontSize: '12px',
    fontWeight: 600, cursor: 'pointer', width: 'auto'
  }
};
