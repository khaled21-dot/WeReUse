/** Pickup locations: a seller's saved spots (users.pickupLocations) and which of them an item uses. */

const spotOf = (p) =>
  p.lat != null && p.lng != null
    ? { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, address: p.address || '' }
    : { lat: null, lng: null, accuracy: null, address: p.address || '' };

/** A saved pickup location as JSON */
const presentPickup = (p) => ({ id: String(p._id), label: p.label, details: p.details || '', ...spotOf(p) });

/**
 * The seller's spots where THIS item can be collected: the ones chosen for the item, or all of the
 * seller's spots when none were chosen (or the chosen ones were removed from the profile since).
 */
function spotsForListing(listing, sellerSpots) {
  const all = sellerSpots || [];
  const chosen = (listing.pickupSpots || []).map(String);
  if (!chosen.length) return all;
  const picked = all.filter((p) => chosen.includes(String(p._id)));
  return picked.length ? picked : all;
}

/** Keeps only ids of spots the seller really has (no borrowing other students' spots). */
function ownSpotIds(ids, sellerSpots) {
  const mine = new Set((sellerSpots || []).map((p) => String(p._id)));
  return (ids || []).filter((id) => mine.has(String(id)));
}

module.exports = { presentPickup, spotsForListing, ownSpotIds };
