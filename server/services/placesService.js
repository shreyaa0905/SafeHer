const getDistanceKm = require('../utils/distance');
const { safeError } = require('../utils/log');

// Real places from OpenStreetMap (Overpass API: free, no account). The AI is not involved.
const URL = () => process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';
const HELP_TYPES = { 'police station': 'police', hospital: 'hospital', pharmacy: 'pharmacy' };
const RADIUS_M = 10000;

const findPlaces = async ({ latitude, longitude }, helpType) => {
  const amenity = HELP_TYPES[helpType];
  // Rounded to about 100 m: precise enough to search, without sharing the exact position.
  const lat = latitude.toFixed(3);
  const lon = longitude.toFixed(3);
  const query = `[out:json][timeout:8];nwr["amenity"="${amenity}"](around:${RADIUS_M},${lat},${lon});out center tags 100;`;
  try {
    const response = await fetch(URL(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'places-lookup/1.0' },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { elements = [] } = await response.json();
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
  } catch (error) {
    console.error(`Places lookup failed: ${safeError(error)}`);
    return { places: [], available: false };
  }
};

module.exports = { findPlaces, HELP_TYPES };
