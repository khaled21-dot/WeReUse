/**
 * Place search for the map, limited to Bangladesh, using OpenStreetMap's Nominatim service.
 * Requests go through our server (never straight from browsers) so we can follow Nominatim's usage
 * policy: an identifying User-Agent, at most ~1 request per second, and a cache of recent answers.
 */
const { GEOCODER_URL } = require('../config/env');

const USER_AGENT = 'WeReUse/1.0 (campus second-hand marketplace; student project)';
const CACHE_LIMIT = 500;
const MIN_GAP_MS = 1100;

const cache = new Map();
let queue = Promise.resolve();
let lastCall = 0;
let fetcher = (...args) => fetch(...args);

const remember = (key, value) => {
  cache.set(key, value);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  return value;
};

/** Runs requests one after another, at least MIN_GAP_MS apart. */
function throttled(task) {
  const run = queue.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return task();
  });
  queue = run.catch(() => {});
  return run;
}

async function call(path, params) {
  const url = new URL(path, GEOCODER_URL);
  Object.entries({ format: 'jsonv2', 'accept-language': 'en', ...params }).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  const key = url.toString();
  if (cache.has(key)) return cache.get(key);
  const body = await throttled(async () => {
    const res = await fetcher(key, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw Object.assign(new Error(`Map search failed (${res.status})`), { status: res.status });
    return res.json();
  });
  return remember(key, body);
}

const place = (r) => ({
  name: (r.name || String(r.display_name || '').split(',')[0] || '').trim(),
  address: String(r.display_name || ''),
  lat: Math.round(Number(r.lat) * 1e6) / 1e6,
  lng: Math.round(Number(r.lon) * 1e6) / 1e6,
  type: r.type || r.category || '',
});

/** Places in Bangladesh matching the text (campus buildings, roads, areas ...). */
async function search(q) {
  const rows = await call('/search', { q, countrycodes: 'bd', limit: 8, addressdetails: 0 });
  return (Array.isArray(rows) ? rows : []).map(place).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

/** The address of a spot (null when there is nothing there). */
async function reverse(lat, lng) {
  const r = await call('/reverse', { lat, lon: lng, zoom: 18 });
  return r && !r.error && r.lat ? place(r) : null;
}

module.exports = { search, reverse, _setFetcher: (fn) => { fetcher = fn; cache.clear(); lastCall = 0; } };
