// Coordinates are either valid or null. They are never replaced with 0,0.
const toNumber = (value) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
};

const parseCoords = (input) => {
  const latitude = toNumber(input?.latitude);
  const longitude = toNumber(input?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  // Exactly 0,0 is open sea; older clients sent it to mean "unknown".
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
};

// Cheap rectangle that contains the whole radius. MongoDB can answer it with the
// compound latitude/longitude index; the exact distance is checked afterwards.
// It works on the documents already stored, so no data migration is needed.
const boundingBoxFilter = ({ latitude, longitude }, radiusKm, prefix = 'location') => {
  const dLat = (radiusKm / 111) * 1.01;
  const filter = { [`${prefix}.latitude`]: { $gte: latitude - dLat, $lte: latitude + dLat } };
  const cos = Math.cos((Math.min(89.9, Math.abs(latitude) + dLat) * Math.PI) / 180);
  const dLon = dLat / cos;
  const min = longitude - dLon;
  const max = longitude + dLon;
  // Near the poles or the 180° meridian the rectangle wraps, so use latitude only.
  if (min >= -180 && max <= 180) filter[`${prefix}.longitude`] = { $gte: min, $lte: max };
  return filter;
};

module.exports = { parseCoords, boundingBoxFilter };
