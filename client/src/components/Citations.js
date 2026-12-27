import React from 'react';

// Sources under a knowledge-base answer. Only https links are rendered as links,
// so a bad URL in the data can never become a javascript: link.
const isSafeUrl = (url) => typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url);

const Citations = ({ citations }) => {
  if (!Array.isArray(citations) || citations.length === 0) return null;
  return (
    <div style={styles.box}>
      <p style={styles.heading}>Sources</p>
      <ol style={styles.list} aria-label="Sources">
        {citations.map((c) => (
          <li key={c.id} style={styles.item}>
            <span style={styles.id}>[{c.id}]</span>{' '}
            {isSafeUrl(c.url)
              ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.title}</a>
              : <span>{c.title}</span>}
            {c.publisher && <span style={styles.publisher}> · {c.publisher}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
};

const styles = {
  box: {
    marginTop: '8px',
    paddingTop: '8px',
    borderTop: '1px solid var(--color-gray-light)',
    fontSize: 'var(--font-xs)'
  },
  heading: {
    margin: '0 0 4px',
    fontWeight: '700',
    color: 'var(--color-gray)'
  },
  list: {
    margin: 0,
    paddingLeft: 0,
    listStyle: 'none'
  },
  item: {
    marginTop: '3px',
    lineHeight: '1.4'
  },
  id: {
    fontWeight: '700'
  },
  publisher: {
    color: 'var(--color-gray)'
  }
};

export default Citations;
