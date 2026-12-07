/**
 * The pickup map: spots that students shared on the map (search by text and/or distance), and the
 * Bangladesh place search used when choosing a spot.
 */
const User = require('../models/User');
const Listing = require('../models/Listing');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const geocoder = require('../utils/geocoder');
const { parse, pickupSearchSchema, geocodeSchema, reverseGeocodeSchema } = require('../utils/validators');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Distance in km between two points (haversine) */
function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** GET /api/map/pickup-spots?q=&lat=&lng=&radiusKm= - pickup spots verified students shared on the map */
exports.pickupSpots = asyncHandler(async (req, res) => {
  const { q, lat, lng, radiusKm } = parse(pickupSearchSchema, req.query);
  const near = lat !== undefined && lng !== undefined ? { lat, lng } : null;
  const words = q ? q.split(/\s+/).filter(Boolean).map((w) => new RegExp(escapeRegex(w), 'i')) : [];

  // $elemMatch: at least ONE spot has a pin ("pickupLocations.lat: {$ne: null}" would demand that ALL do)
  const filter = { status: 'active', verificationStatus: 'verified', pickupLocations: { $elemMatch: { lat: { $ne: null } } } };
  if (words.length) {
    // every word must appear in the spot's name, details, address - or the student's name
    filter.$and = words.map((re) => ({
      $or: [{ 'pickupLocations.label': re }, { 'pickupLocations.details': re }, { 'pickupLocations.address': re }, { name: re }],
    }));
  }
  const people = await User.find(filter).select('name avatar department staffOf pickupLocations').limit(500).lean();

  const spots = [];
  people.forEach((u) => {
    (u.pickupLocations || []).forEach((p) => {
      if (p.lat == null || p.lng == null) return;
      const haystack = `${p.label} ${p.details} ${p.address} ${u.name}`;
      if (words.some((re) => !re.test(haystack))) return;
      const distance = near ? distanceKm(near, p) : null;
      if (near && distance > radiusKm) return;
      spots.push({
        id: String(p._id),
        label: p.label,
        details: p.details || '',
        address: p.address || '',
        lat: p.lat,
        lng: p.lng,
        accuracy: p.accuracy ?? null,
        distanceKm: distance == null ? null : Math.round(distance * 100) / 100,
        owner: { id: String(u._id), name: u.name, avatar: u.avatar || null, department: u.department || '', isAdmin: Boolean(u.staffOf) },
      });
    });
  });
  spots.sort((a, b) => (near ? a.distanceKm - b.distanceKm : a.label.localeCompare(b.label)));
  const shown = spots.slice(0, 300);

  // how many items each owner has for sale right now (shown on the map popup)
  const ownerIds = [...new Set(shown.map((s) => s.owner.id))];
  const counts = await Listing.aggregate([
    { $match: { seller: { $in: people.filter((u) => ownerIds.includes(String(u._id))).map((u) => u._id) }, status: 'available' } },
    { $group: { _id: '$seller', n: { $sum: 1 } } },
  ]);
  const byOwner = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  shown.forEach((s) => {
    s.owner.activeListings = byOwner[s.owner.id] || 0;
  });

  res.json({ success: true, data: { spots: shown, total: spots.length } });
});

const geocoderProblem = (err) => {
  console.error('Map search failed:', err.message);
  return new AppError('The map search is not available right now. Please try again in a moment, or drop the pin on the map yourself.', 502, { code: 'GEOCODER_UNAVAILABLE' });
};

/** GET /api/map/geocode?q= - places in Bangladesh */
exports.geocode = asyncHandler(async (req, res) => {
  const { q } = parse(geocodeSchema, req.query);
  try {
    res.json({ success: true, data: { places: await geocoder.search(q) } });
  } catch (err) {
    throw geocoderProblem(err);
  }
});

/** GET /api/map/reverse?lat=&lng= - the address at a spot */
exports.reverse = asyncHandler(async (req, res) => {
  const { lat, lng } = parse(reverseGeocodeSchema, req.query);
  try {
    res.json({ success: true, data: { place: await geocoder.reverse(lat, lng) } });
  } catch (err) {
    throw geocoderProblem(err);
  }
});

exports._test = { distanceKm };
