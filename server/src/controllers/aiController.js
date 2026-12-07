'use strict';
/**
 * ReUse AI endpoints: fair price ranges for buyers (and a price suggestion for sellers),
 * plus the admin page's model status and "retrain now".
 */
const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const Category = require('../models/Category');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parse, aiEstimateSchema } = require('../utils/validators');
const assistant = require('../ai/assistant');

const notFound = () => new AppError('Item not found.', 404);

/** POST /api/ai/price-estimate   { title, category?, condition, usedValue?, usedUnit?, price? } */
exports.estimate = asyncHandler(async (req, res) => {
  const input = parse(aiEstimateSchema, req.body);
  const category = input.category ? await Category.findById(input.category).select('name').lean() : null;
  const usedMonths = input.condition === 'new' ? 0 : assistant.monthsOf({ value: input.usedValue, unit: input.usedUnit || 'months' });
  const estimate = await assistant.estimate({
    title: input.title,
    category: category ? category.name : '',
    condition: input.condition,
    usedMonths,
    price: input.price,
  });
  res.json({ success: true, data: { estimate } });
});

/** GET /api/ai/listings/:id/price-check   - is this item's price fair? (items for sale only) */
exports.checkListing = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
  const listing = await Listing.findById(req.params.id).populate('category', 'name isActive').populate('seller', 'status').lean();
  if (!listing) throw notFound();
  const mine = req.user.role === 'student' && String(listing.seller && listing.seller._id) === String(req.user._id);
  const visible = listing.status === 'available' && listing.category && listing.category.isActive && listing.seller && listing.seller.status === 'active';
  if (!visible && !mine && req.user.role !== 'admin') throw notFound();
  if (listing.listingType !== 'sell' || !listing.price) {
    throw new AppError('ReUse AI only checks prices of items for sale.', 400, { code: 'NOT_FOR_SALE' });
  }

  const estimate = await assistant.estimate({
    title: listing.title,
    category: listing.category ? listing.category.name : '',
    condition: listing.condition,
    usedMonths: assistant.monthsOf(listing.usedFor),
    price: listing.price,
  });
  res.json({ success: true, data: { estimate } });
});

/** GET /api/ai/model   (admin) */
exports.modelStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { model: await assistant.status() } });
});

/** POST /api/ai/model/retrain   (admin) */
exports.retrain = asyncHandler(async (req, res) => {
  await assistant.train(`retrained by ${req.user.name}`);
  res.json({ success: true, message: 'ReUse AI was retrained with the latest sales.', data: { model: await assistant.status() } });
});
