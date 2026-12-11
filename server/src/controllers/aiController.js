'use strict';
/**
 * WeReUse AI Assistant endpoints: fair price ranges for buyers (and a price suggestion for sellers),
 * the assistant chat (find items from a description, answer questions about WeReUse),
 * plus the admin page's model status and "retrain now".
 */
const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const Category = require('../models/Category');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const AssistantMessage = require('../models/AssistantMessage');
const { parse, aiEstimateSchema, assistantAskSchema } = require('../utils/validators');
const assistant = require('../ai/assistant');
const chat = require('../ai/chatAssistant');
const { presentListing, listingWithRelations } = require('./listingController');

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
    throw new AppError('WeReUse AI Assistant only checks prices of items for sale.', 400, { code: 'NOT_FOR_SALE' });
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
  res.json({ success: true, message: 'WeReUse AI Assistant was retrained with the latest sales.', data: { model: await assistant.status() } });
});

// ---------------------------------------------------------------------------------------------------
// The assistant chat
// ---------------------------------------------------------------------------------------------------
const SHOWN = 6; // items in one answer
const CANDIDATES = 300; // newest matching items that are ranked
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fullName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

/** Available items a student may see (active categories, sellers not blocked), as browse does. */
async function visibleFilter(search) {
  const activeIds = await Category.find({ isActive: true }).distinct('_id');
  const filter = { status: 'available', category: { $in: activeIds } };
  if (search.category) {
    const ok = activeIds.some((id) => String(id) === search.category.id);
    filter.category = ok ? new mongoose.Types.ObjectId(search.category.id) : { $in: [] };
  }
  const blocked = await User.find({ status: { $ne: 'active' } }).distinct('_id');
  if (blocked.length) filter.seller = { $nin: blocked };
  if (search.type) filter.listingType = search.type;
  if (search.condition) filter.condition = { $in: search.condition };
  if (search.minPrice !== undefined || search.maxPrice !== undefined) {
    filter.price = {};
    if (search.minPrice !== undefined) filter.price.$gte = search.minPrice;
    if (search.maxPrice !== undefined) filter.price.$lte = search.maxPrice;
  }
  // any keyword (or a synonym) at the start of a word in the title or the description
  const terms = [...new Set(search.terms.flat())];
  if (terms.length) {
    const rx = terms.map((t) => new RegExp(`(^|[^a-z0-9])${escapeRegex(t)}`, 'i'));
    filter.$or = [{ title: { $in: rx } }, { description: { $in: rx } }];
  }
  return filter;
}

async function findItems(search) {
  const filter = await visibleFilter(search);
  const sort = search.sort === 'price_asc' ? { price: 1, createdAt: -1 } : search.sort === 'price_desc' ? { price: -1, createdAt: -1 } : { createdAt: -1, _id: -1 };
  const found = await listingWithRelations(Listing.find(filter).sort(sort).limit(CANDIDATES)).lean();
  if (!search.terms.length) return { items: found, total: found.length, main: null };

  // best matches first: more of the keywords, then in the title rather than the description
  const ranked = found
    .map((l, i) => ({ l, i, ...chat.relevance(l, search.terms) }))
    .filter((r) => r.matched > 0)
    .sort((a, b) => (search.sort === 'relevance' ? b.matched - a.matched || b.score - a.score || a.i - b.i : b.matched - a.matched || a.i - b.i));
  // the keyword most results contain - the browse page searches one phrase
  const counts = search.keywords.map((k, idx) => ({ k, n: ranked.filter((r) => chat.relevance(r.l, [search.terms[idx]]).matched).length }));
  const main = counts.sort((a, b) => b.n - a.n)[0];
  return { items: ranked.map((r) => r.l), total: ranked.length, main: main && main.n ? main.k : null };
}

/** Saves one question and its answer (items as ids only - they are looked up fresh when shown again). */
async function saveExchange(owner, question, answer) {
  const at = Date.now();
  await AssistantMessage.insertMany([
    { owner, from: 'me', text: question, createdAt: new Date(at) },
    {
      owner,
      from: 'ai',
      text: answer.reply,
      kind: answer.kind,
      listingIds: answer.listings ? answer.listings.map((l) => l.id) : undefined,
      total: answer.total,
      browseLink: answer.browseLink,
      links: answer.links && answer.links.length ? answer.links : undefined,
      createdAt: new Date(at + 1), // always after the question
    },
  ]);
}

/** POST /api/ai/assistant   { message } -> { reply, kind, listings?, total?, browseLink?, links, suggestions } */
exports.ask = asyncHandler(async (req, res) => {
  const { message } = parse(assistantAskSchema, req.body);
  const categories = (await Category.find({ isActive: true }).select('name').sort({ name: 1 }).lean()).map((c) => ({ id: String(c._id), name: c.name }));
  const plan = chat.understand(message, { categories });
  const name = fullName(req.user.name); // greet by the full name
  // every question and answer is saved for AssistantMessage.KEEP_DAYS days (then MongoDB deletes it)
  const send = async (data) => {
    const answer = { links: [], suggestions: [], ...data };
    await saveExchange(req.user._id, message, answer);
    res.json({ success: true, data: answer });
  };

  if (plan.intent === 'greeting') {
    return send({
      kind: 'greeting',
      reply: `Hi${name ? ` ${name}` : ''}! I am WeReUse AI Assistant. Tell me what you are looking for and I will find it, or ask me anything about WeReUse.`,
      suggestions: chat.SUGGESTIONS,
    });
  }
  if (plan.intent === 'thanks') return send({ kind: 'thanks', reply: 'You are welcome! Anything else I can help you find?' });

  if (plan.intent === 'help') {
    const t = plan.topic;
    let reply = t.answer;
    if (t.id === 'categories') reply = categories.length ? `${t.answer} ${categories.map((c) => c.name).join(', ')}.` : 'There are no categories yet.';
    return send({ kind: 'help', topic: t.id, reply, links: t.links });
  }

  if (plan.intent === 'search') {
    const search = plan.search;
    let { items, total, main } = await findItems(search);
    let relaxed = '';
    // nothing with every filter: try again without the category / condition, and say so
    if (!total && (search.category || search.condition) && search.keywords.length) {
      const looser = { ...search, category: null, condition: undefined };
      const again = await findItems(looser);
      if (again.total) {
        ({ items, total, main } = again);
        relaxed = search.category ? ` (not only in ${search.category.name})` : ' (in any condition)';
        Object.assign(search, looser);
      }
    }
    const what = chat.describeSearch(search);
    const browseLink = chat.browseLink({ ...search, keywords: main ? [main] : [] });
    if (!total) {
      return send({
        kind: 'search',
        reply: `I could not find any available items for ${what} right now. Try fewer or simpler words (for example just "laptop"), a higher price limit, or check again later - new items are posted every day.`,
        listings: [],
        total: 0,
        browseLink: '/listings',
        suggestions: ['Show the newest items', 'Free items', 'How do I sell an item?'],
      });
    }
    const shown = items.slice(0, SHOWN).map((l) => presentListing(l, req.user, req.marketplaceId));
    const count = total >= CANDIDATES ? `${CANDIDATES}+` : String(total);
    return send({
      kind: 'search',
      reply:
        total === 1
          ? `I found 1 item for ${what}${relaxed}:`
          : `I found ${count} items for ${what}${relaxed}.${total > SHOWN ? ` Here are the ${SHOWN} best matches:` : ''}`,
      listings: shown,
      total,
      browseLink,
    });
  }

  return send({
    kind: 'unknown',
    reply:
      'Sorry, I did not understand that. Describe the item you need (for example "a used bicycle under 5000") or ask me about verification, selling, paying, pickup or safety.',
    suggestions: chat.SUGGESTIONS,
  });
});

// ---------------------------------------------------------------------------------------------------
// Chat history (the last 7 days)
// ---------------------------------------------------------------------------------------------------
const HISTORY_LIMIT = 200; // newest messages sent back

/** The items of old answers that are still on offer and visible to everyone (as on the browse page). */
async function stillVisible(ids, req) {
  if (!ids.length) return new Map();
  const [activeIds, blocked] = await Promise.all([Category.find({ isActive: true }).distinct('_id'), User.find({ status: { $ne: 'active' } }).distinct('_id')]);
  const filter = { _id: { $in: ids }, status: 'available', category: { $in: activeIds } };
  if (blocked.length) filter.seller = { $nin: blocked };
  const found = await listingWithRelations(Listing.find(filter)).lean();
  return new Map(found.map((l) => [String(l._id), presentListing(l, req.user, req.marketplaceId)]));
}

/** GET /api/ai/assistant/history   -> { messages: [...oldest first], keepDays } (only the logged-in account's) */
exports.history = asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - AssistantMessage.KEEP_SECONDS * 1000); // MongoDB's clean-up can lag a minute
  const docs = (
    await AssistantMessage.find({ owner: req.user._id, createdAt: { $gte: since } })
      .sort({ createdAt: -1, _id: -1 })
      .limit(HISTORY_LIMIT)
      .lean()
  ).reverse();
  const items = await stillVisible([...new Set(docs.flatMap((d) => (d.listingIds || []).map(String)))], req);
  const messages = docs.map((d) => {
    const m = { id: String(d._id), from: d.from, text: d.text, createdAt: d.createdAt };
    if (d.from === 'ai') {
      m.kind = d.kind;
      m.links = d.links || [];
      if (d.listingIds) {
        m.listings = d.listingIds.map((id) => items.get(String(id))).filter(Boolean);
        m.gone = d.listingIds.length - m.listings.length; // sold, deleted or hidden since
        m.total = d.total;
        m.browseLink = d.browseLink;
      }
    }
    return m;
  });
  res.json({ success: true, data: { messages, keepDays: AssistantMessage.KEEP_DAYS } });
});

/** DELETE /api/ai/assistant/history   - "Clear chat": deletes the logged-in account's assistant chat now */
exports.clearHistory = asyncHandler(async (req, res) => {
  const { deletedCount } = await AssistantMessage.deleteMany({ owner: req.user._id });
  res.json({ success: true, message: 'Chat cleared.', data: { deleted: deletedCount } });
});
