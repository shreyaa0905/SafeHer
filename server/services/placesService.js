const getDistanceKm = require('../utils/distance');
const { safeError } = require('../utils/log');

// Real places from OpenStreetMap (Overpass API: free, no account). The AI is not involved.
// These public servers are often overloaded, so the next one is tried when one fails.
const SERVERS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const servers = () => (process.env.OVERPASS_URL ? [process.env.OVERPASS_URL, SERVERS[0]] : SERVERS);
const HELP_TYPES = { 'police station': 'police', hospital: 'hospital', pharmacy: 'pharmacy' };
const RADIUS_M = 10000;

const query = async (url, data) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'places-lookup/1.0' },
    body: new URLSearchParams({ data }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { elements, remark } = await response.json();
  // Overpass reports its own timeouts with status 200 and an incomplete list.
  if (!Array.isArray(elements) || /error/i.test(remark || '')) throw new Error('incomplete answer');
  return elements;
};

const queryAny = async (data) => {
  for (const url of servers()) {
    try {
      return await query(url, data);
    } catch (error) {
      console.error(`Places lookup failed: ${safeError(error)}`);
    }
  }
  return null;
};

const findPlaces = async ({ latitude, longitude }, helpType) => {
  const amenity = HELP_TYPES[helpType];
  // Rounded to about 100 m: precise enough to search, without sharing the exact position.
  const lat = latitude.toFixed(3);
  const lon = longitude.toFixed(3);
  // The list is not sorted by distance, so it must be long enough to contain the nearest.
  const data = `[out:json][timeout:8];nwr["amenity"="${amenity}"](around:${RADIUS_M},${lat},${lon});out center tags 2000;`;
  const elements = await queryAny(data);
  if (!elements) return { places: [], available: false };
  const places = elements
    .map((e) => ({ tags: e.tags || {}, latitude: e.lat ?? e.center?.lat, longitude: e.lon ?? e.center?.lon }))
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
    .map((p) => ({
      name: String(p.tags['name:en'] || p.tags.name || `Unnamed ${helpType}`).slice(0, 120),
      phone: String(p.tags.phone || p.tags['contact:phone'] || '').slice(0, 40) || null,
      latitude: p.latitude,
      longitude: p.longitude,
      distanceKm: Number(getDistanceKm(latitude, longitude, p.latitude, p.longitude).toFixed(1)),
      directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 5);
  return { places, available: true };
};

module.exports = { findPlaces, HELP_TYPES };
