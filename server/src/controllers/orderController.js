'use strict';
/**
 * Demo payments: checkout, purchases, the wallet, pickup locations and seller ratings.
 *
 * All money here is DEMO money. A purchase moves it from the buyer's wallet to the seller's wallet.
 * MongoDB transactions need a replica set, which a local development install usually is not, so a
 * purchase is made of small ATOMIC steps that are undone in reverse order if a later step fails:
 *
 *   1. claim the item       Listing  available -> closed       (only one buyer can win)
 *   2. take the money       buyer.walletBalance -= amount      (only if the balance is high enough)
 *   3. pay the seller       seller.walletBalance += amount
 *   4. record it            Order + two ledger entries + chat line + notifications
 */
const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const User = require('../models/User');
const Order = require('../models/Order');
const Rating = require('../models/Rating');
const WalletTransaction = require('../models/WalletTransaction');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { emitToUser } = require('../utils/realtime');
const { formatTaka } = require('../utils/chatRules');
const { MAX_PICKUP_LOCATIONS } = require('../utils/paymentConstants');
const {
  parse,
  pickupLocationSchema,
  checkoutQuerySchema,
  createOrderSchema,
  ordersQuerySchema,
  rateOrderSchema,
} = require('../utils/validators');
const { postSystemMessage } = require('./chatController');
const { refreshSellerRating } = require('./ratingController');

const problem = (status, code, message, extra = {}) => new AppError(message, status, { code, ...extra });
const sameId = (a, b) => String(a) === String(b);
const PERSON_FIELDS = 'name avatar department batch verificationStatus rating ratingCount';

// ---------- shaping ----------
const spotOf = (p) =>
  p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, address: p.address || '' } : { lat: null, lng: null, accuracy: null, address: p.address || '' };
const presentPickup = (p) => ({ id: String(p._id), label: p.label, details: p.details || '', ...spotOf(p) });
/** An OpenStreetMap link for a spot (put in chat lines, so both sides can open it) */
const mapLink = (p) => (p.lat != null && p.lng != null ? `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}` : '');

const presentPerson = (p) =>
  p && p._id
    ? {
        id: String(p._id),
        name: p.name,
        avatar: p.avatar || null,
        isVerified: p.verificationStatus === 'verified',
        rating: p.rating || 0,
        ratingCount: p.ratingCount || 0,
      }
    : { id: p ? String(p) : null, name: 'Deleted account', avatar: null, isVerified: false, rating: 0, ratingCount: 0 };

function presentOrder(o, viewerId) {
  const listing = o.listing && o.listing._id ? o.listing : null;
  return {
    id: String(o._id),
    myRole: sameId(o.buyer && o.buyer._id ? o.buyer._id : o.buyer, viewerId) ? 'buyer' : 'seller',
    amount: o.amount,
    source: o.source,
    negotiated: Boolean(o.offerMessage),
    conversationId: o.conversation ? String(o.conversation) : null,
    pickupLocation: {
      label: o.pickupLocation.label,
      details: o.pickupLocation.details || '',
      suggestedByBuyer: Boolean(o.pickupLocation.suggestedByBuyer),
      lat: o.pickupLocation.lat ?? null,
      lng: o.pickupLocation.lng ?? null,
      address: o.pickupLocation.address || '',
    },
    listing: {
      id: listing ? String(listing._id) : String(o.listing),
      title: (listing && listing.title) || o.listingSnapshot.title || 'Deleted item',
      image: (listing && listing.images && listing.images[0]) || o.listingSnapshot.image || null,
      deleted: !listing,
    },
    buyer: presentPerson(o.buyer),
    seller: presentPerson(o.seller),
    status: o.status,
    rated: Boolean(o.rated),
    createdAt: o.createdAt,
  };
}

const presentTransaction = (t) => ({
  id: String(t._id),
  type: t.type,
  amount: t.amount,
  balanceAfter: t.balanceAfter,
  note: t.note || '',
  orderId: t.order ? String(t.order) : null,
  createdAt: t.createdAt,
});

// ---------- helpers ----------
async function notify(userId, type, relatedId, message) {
  try {
    await Notification.create({ userId, type, relatedId, message: String(message).slice(0, 300) });
    emitToUser(userId, 'notification:new', {});
  } catch (err) {
    console.error('Could not create the notification:', err.message); // the purchase itself is already saved
  }
}

/**
 * Everything the buyer needs to see (and the server needs to check) before paying for an item.
 * The price is the item's price, or the price agreed in the buyer's chat about it (an accepted offer).
 */
async function resolveCheckout(buyer, listingId, conversationId) {
  const listing = await Listing.findById(listingId)
    .populate('category', 'isActive')
    .populate('seller', `${PERSON_FIELDS} status pickupLocations`);

  if (!listing || !listing.seller || !listing.category) throw problem(404, 'LISTING_UNAVAILABLE', 'This item is not available.');
  if (sameId(listing.seller._id, buyer._id)) throw problem(400, 'OWN_LISTING', 'You cannot buy your own item.');
  if (listing.listingType !== 'sell') {
    throw problem(400, 'NOT_FOR_SALE', 'Only items for sale can be paid for. Use the chat to arrange exchanges and free items.');
  }
  if (listing.status !== 'available' || !listing.category.isActive || listing.seller.status !== 'active') {
    throw problem(409, 'LISTING_UNAVAILABLE', 'This item is no longer available.');
  }

  // There is at most one conversation per (item, buyer). If the buyer negotiated a price there, use it.
  const conversation = await Conversation.findOne({ listing: listing._id, buyer: buyer._id });
  if (conversationId && (!conversation || !sameId(conversation._id, conversationId))) {
    throw problem(404, 'NOT_FOUND', 'Conversation not found.');
  }

  let amount = listing.price;
  let offerMessage = null;
  if (conversation && conversation.agreedOffer) {
    const offer = await Message.findById(conversation.agreedOffer).select('offer').lean();
    if (offer && offer.offer && offer.offer.kind === 'price' && offer.offer.status === 'accepted') {
      amount = offer.offer.amount;
      offerMessage = offer._id;
    }
  }

  return { listing, seller: listing.seller, amount, conversation, offerMessage };
}

/** Undo step 1 (and 2) of a purchase that could not be finished. Never throws. */
async function rollBack({ listingId, buyerId, amount }) {
  try {
    if (buyerId) await User.updateOne({ _id: buyerId }, { $inc: { walletBalance: amount } });
  } catch (err) {
    console.error(`URGENT: could not refund ${amount} to buyer ${buyerId}:`, err.message);
  }
  try {
    await Listing.updateOne({ _id: listingId, status: 'closed' }, { $set: { status: 'available' } });
  } catch (err) {
    console.error(`Could not re-open item ${listingId}:`, err.message);
  }
}

// ---------- endpoints: checkout & orders ----------

/** GET /api/orders/checkout?listingId=&conversationId=   - what the confirm screen shows */
exports.checkout = asyncHandler(async (req, res) => {
  const { listingId, conversationId } = parse(checkoutQuerySchema, req.query);
  const { listing, seller, amount, offerMessage } = await resolveCheckout(req.user, listingId, conversationId);
  const fresh = await User.findById(req.user._id).select('walletBalance').lean();
  const balance = (fresh && fresh.walletBalance) || 0;

  res.json({
    success: true,
    data: {
      checkout: {
        listing: { id: String(listing._id), title: listing.title, image: listing.images[0] || null, price: listing.price },
        seller: presentPerson(seller),
        amount,
        negotiated: Boolean(offerMessage),
        balance,
        balanceAfter: balance - amount,
        canAfford: balance >= amount,
        pickupLocations: (seller.pickupLocations || []).map(presentPickup),
      },
    },
  });
});

/** POST /api/orders   { listingId, pickupLocationId | customPickup: { label, details? }, expectedAmount, conversationId? } */
exports.createOrder = asyncHandler(async (req, res) => {
  const input = parse(createOrderSchema, req.body);
  const buyer = req.user;
  const { listing, seller, amount, conversation, offerMessage } = await resolveCheckout(buyer, input.listingId, input.conversationId);

  if (amount !== input.expectedAmount) {
    throw problem(409, 'PRICE_CHANGED', `The price is now ${formatTaka(amount)}. Please check and confirm again.`);
  }
  // A seller's saved spot, or a place the buyer suggests (needed when the seller has not saved any spots)
  const pickup = input.customPickup
    ? { ...input.customPickup, suggestedByBuyer: true }
    : (seller.pickupLocations || []).find((p) => sameId(p._id, input.pickupLocationId));
  if (!pickup) {
    const message = 'Choose one of the seller’s pickup locations.';
    throw problem(400, 'VALIDATION_ERROR', message, { errors: { pickupLocationId: message } });
  }
  const current = await User.findById(buyer._id).select('walletBalance').lean();
  if (!current || (current.walletBalance || 0) < amount) {
    throw problem(409, 'INSUFFICIENT_BALANCE', `Your wallet balance is too low for this purchase (${formatTaka(amount)}).`);
  }

  // 1. claim the item - if two buyers pay at the same moment, only one of them gets it
  const claimed = await Listing.findOneAndUpdate(
    { _id: listing._id, status: 'available', price: listing.price },
    { $set: { status: 'closed' } },
    { new: true }
  );
  if (!claimed) throw problem(409, 'LISTING_UNAVAILABLE', 'Someone else just bought this item, or the seller changed it.');

  // 2. take the money (the filter makes it impossible to go below zero)
  const debited = await User.findOneAndUpdate(
    { _id: buyer._id, status: 'active', walletBalance: { $gte: amount } },
    { $inc: { walletBalance: -amount } },
    { new: true, projection: { walletBalance: 1 } }
  );
  if (!debited) {
    await rollBack({ listingId: listing._id, buyerId: null, amount });
    throw problem(409, 'INSUFFICIENT_BALANCE', `Your wallet balance is too low for this purchase (${formatTaka(amount)}).`);
  }

  // 3. pay the seller
  let credited;
  try {
    credited = await User.findOneAndUpdate({ _id: seller._id }, { $inc: { walletBalance: amount } }, { new: true, projection: { walletBalance: 1 } });
  } catch (err) {
    await rollBack({ listingId: listing._id, buyerId: buyer._id, amount });
    throw err;
  }
  if (!credited) {
    await rollBack({ listingId: listing._id, buyerId: buyer._id, amount });
    throw problem(409, 'LISTING_UNAVAILABLE', 'The seller’s account is no longer available.');
  }

  // 4. record it. The money has moved: from here on, problems are logged instead of undoing the sale.
  const order = await Order.create({
    listing: listing._id,
    buyer: buyer._id,
    seller: seller._id,
    amount,
    source: input.conversationId ? 'chat' : 'direct',
    conversation: conversation ? conversation._id : null,
    offerMessage,
    pickupLocation: {
      label: pickup.label,
      details: pickup.details || '',
      suggestedByBuyer: Boolean(pickup.suggestedByBuyer),
      lat: pickup.lat ?? null,
      lng: pickup.lng ?? null,
      address: pickup.address || '',
    },
    listingSnapshot: { title: listing.title, image: listing.images[0] || '' },
  });

  try {
    await WalletTransaction.insertMany([
      { user: buyer._id, type: 'purchase', amount: -amount, balanceAfter: debited.walletBalance, order: order._id, note: listing.title.slice(0, 200) },
      { user: seller._id, type: 'sale', amount, balanceAfter: credited.walletBalance, order: order._id, note: listing.title.slice(0, 200) },
    ]);
  } catch (err) {
    console.error(`Could not write the wallet ledger for order ${order._id}:`, err.message);
  }

  const link = mapLink(pickup);
  const where = `${pickup.details ? `${pickup.label} (${pickup.details})` : pickup.label}${link ? ` - map: ${link}` : ''}${pickup.suggestedByBuyer ? ' - suggested by the buyer, please confirm in the chat' : ''}`;
  if (conversation) {
    await postSystemMessage(
      conversation,
      'buyer',
      `${buyer.name} paid ${formatTaka(amount)} with the WeReUse demo wallet. Pickup: ${where}. The item is now sold.`
    ).catch((err) => console.error('Could not post the payment line in the chat:', err.message));
  }

  emitToUser(buyer._id, 'wallet:update', { balance: debited.walletBalance });
  emitToUser(seller._id, 'wallet:update', { balance: credited.walletBalance });
  emitToUser(seller._id, 'order:new', { orderId: String(order._id) });
  await notify(seller._id, 'order', order._id, `${buyer.name} bought "${listing.title}" for ${formatTaka(amount)}. Pickup: ${where}.`);
  await notify(buyer._id, 'order', order._id, `You bought "${listing.title}" for ${formatTaka(amount)}. Pick it up at: ${where}.`);

  const full = await Order.findById(order._id).populate('buyer', PERSON_FIELDS).populate('seller', PERSON_FIELDS).populate('listing', 'title images').lean();
  res.status(201).json({
    success: true,
    message: 'Payment complete. The item is yours!',
    data: { order: presentOrder(full, buyer._id), balance: debited.walletBalance },
  });
});

/** GET /api/orders?role=buying|selling   - my purchases or my sales */
exports.listOrders = asyncHandler(async (req, res) => {
  const { role } = parse(ordersQuerySchema, req.query);
  const filter = role === 'selling' ? { seller: req.user._id } : { buyer: req.user._id };
  const orders = await Order.find(filter)
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('buyer', PERSON_FIELDS)
    .populate('seller', PERSON_FIELDS)
    .populate('listing', 'title images')
    .lean();

  // the buyer's own rating of each order, so the page can show it
  const ratings = await Rating.find({ order: { $in: orders.map((o) => o._id) } }).select('order stars comment').lean();
  const byOrder = new Map(ratings.map((r) => [String(r.order), r]));

  res.json({
    success: true,
    data: {
      orders: orders.map((o) => {
        const r = byOrder.get(String(o._id));
        return { ...presentOrder(o, req.user._id), rating: r ? { stars: r.stars, comment: r.comment } : null };
      }),
    },
  });
});

// ---------- ratings ----------

/** POST /api/orders/:id/rating   { stars: 1-5, comment? }   - the buyer rates the seller, once per order */
exports.rateOrder = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Order not found.', 404);
  const { stars, comment } = parse(rateOrderSchema, req.body);

  const order = await Order.findOne({ _id: req.params.id, buyer: req.user._id });
  if (!order) throw new AppError('Order not found.', 404);
  if (order.rated) throw problem(409, 'ALREADY_RATED', 'You have already rated this purchase.');

  try {
    await Rating.create({ order: order._id, seller: order.seller, buyer: req.user._id, stars, comment });
  } catch (err) {
    if (err.code === 11000) throw problem(409, 'ALREADY_RATED', 'You have already rated this purchase.');
    throw err;
  }
  await Order.updateOne({ _id: order._id }, { $set: { rated: true } });
  const summary = await refreshSellerRating(order.seller);

  await notify(
    order.seller,
    'rating',
    order._id,
    `${req.user.name} rated you ${stars} star${stars === 1 ? '' : 's'} for "${order.listingSnapshot.title || 'an item'}".`
  );

  res.status(201).json({ success: true, message: 'Thanks for rating the seller!', data: { rating: { stars, comment }, seller: summary } });
});

// ---------- wallet ----------

/** GET /api/wallet   - my demo balance and the latest wallet history */
exports.getWallet = asyncHandler(async (req, res) => {
  const [me, transactions] = await Promise.all([
    User.findById(req.user._id).select('walletBalance').lean(),
    WalletTransaction.find({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).limit(100).lean(),
  ]);
  res.json({
    success: true,
    data: { balance: (me && me.walletBalance) || 0, transactions: transactions.map(presentTransaction) },
  });
});

// ---------- pickup locations ----------

/** GET /api/profile/pickup-locations */
exports.listPickupLocations = asyncHandler(async (req, res) => {
  const me = await User.findById(req.user._id).select('pickupLocations').lean();
  res.json({ success: true, data: { pickupLocations: ((me && me.pickupLocations) || []).map(presentPickup) } });
});

/** POST /api/profile/pickup-locations   { label, details? } */
exports.addPickupLocation = asyncHandler(async (req, res) => {
  const spot = parse(pickupLocationSchema, req.body);
  // The size filter keeps the limit even if two requests arrive at once
  const updated = await User.findOneAndUpdate(
    { _id: req.user._id, [`pickupLocations.${MAX_PICKUP_LOCATIONS - 1}`]: { $exists: false } },
    { $push: { pickupLocations: spot } },
    { new: true, projection: { pickupLocations: 1 } }
  );
  if (!updated) throw problem(400, 'TOO_MANY_LOCATIONS', `You can save up to ${MAX_PICKUP_LOCATIONS} pickup locations. Remove one first.`);
  res.status(201).json({ success: true, message: 'Pickup location added.', data: { pickupLocations: updated.pickupLocations.map(presentPickup) } });
});

/** DELETE /api/profile/pickup-locations/:locationId */
exports.removePickupLocation = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.locationId)) throw new AppError('Pickup location not found.', 404);
  const updated = await User.findOneAndUpdate(
    { _id: req.user._id, 'pickupLocations._id': req.params.locationId },
    { $pull: { pickupLocations: { _id: req.params.locationId } } },
    { new: true, projection: { pickupLocations: 1 } }
  );
  if (!updated) throw new AppError('Pickup location not found.', 404);
  res.json({ success: true, message: 'Pickup location removed.', data: { pickupLocations: updated.pickupLocations.map(presentPickup) } });
});

exports._test = { presentOrder, presentTransaction, resolveCheckout };
exports.presentOrder = presentOrder;
exports.presentTransaction = presentTransaction;
