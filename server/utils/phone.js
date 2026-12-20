// Converts common Indian and international formats to E.164, or returns null.
const normalizePhone = (input) => {
  if (typeof input !== 'string') return null;
  let phone = input.trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  if (/^0[6-9]\d{9}$/.test(phone)) phone = phone.slice(1);
  if (/^[6-9]\d{9}$/.test(phone)) phone = `+91${phone}`;
  if (/^91[6-9]\d{9}$/.test(phone)) phone = `+${phone}`;
  if (phone.startsWith('+91') && !/^\+91[6-9]\d{9}$/.test(phone)) return null;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
};
module.exports = { normalizePhone };
