// Helpers that keep personal data and credentials out of the logs.
const maskPhone = (phone) => {
  const text = String(phone || '');
  return text.length > 4 ? `***${text.slice(-3)}` : '***';
};

const safeError = (error) => {
  const name = error?.name || 'Error';
  const code = error?.code ? ` code=${error.code}` : '';
  const message = String(error?.message || '')
    .replace(/mongodb(\+srv)?:\/\/\S+/gi, '[db-uri]')
    .replace(/[\w.-]+\.mongodb\.net/gi, '[db-host]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '[number]')
    .slice(0, 300);
  return `${name}${code}: ${message}`;
};

module.exports = { maskPhone, safeError };
