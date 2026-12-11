'use strict';
/**
 * WeReUse AI Assistant - the chat behind the floating assistant button.
 *
 * Written for WeReUse (no outside AI service, no API key). Two jobs:
 *   1. Find items: a description such as "a used laptop under 30k for coding" becomes a search -
 *      keywords (with common synonyms), a price range, the item type (sell / exchange / free), the
 *      condition, a category and the order (cheapest first ...).
 *   2. Answer questions about WeReUse (verification, selling, paying, pickup, safety ...) from the
 *      help topics below, each with a link to the right page.
 *
 * This file is PURE (no database): it turns a message into a plan. controllers/aiController.js runs
 * the search and writes the reply.
 */

const MAX_KEYWORDS = 6;

const plain = (s) =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

// ---------------------------------------------------------------------------------------------------
// Help topics. `keys` are phrases (matched as whole words, a trailing "s" allowed); the most matches wins.
// ---------------------------------------------------------------------------------------------------
const HELP = [
  {
    id: 'verify',
    keys: ['verify', 'verified', 'verification', 'id card', 'student id', 'approve', 'approved', 'approval', 'pending', 'rejected', 'id check', 'registration number'],
    answer:
      'After you sign up, I read your university ID card myself: the registration number, your name and the barcode. A clear photo is usually approved in about a minute, and your dashboard updates by itself. If I am not sure, an admin checks the card. If it is rejected, the dashboard tells you why, and you can upload a new photo there.',
    links: [{ to: '/dashboard', label: 'Open my dashboard' }],
  },
  {
    id: 'sell',
    keys: ['sell', 'selling', 'post', 'posting', 'list an item', 'listing', 'add an item', 'upload an item', 'give away', 'donate', 'put up'],
    answer:
      'Tap the round + button (bottom right) or go to "Sell an item". Choose sell (with a price), exchange or donate, pick a category and the condition, and add 1-5 photos. Not sure about the price? Press "Ask WeReUse AI Assistant for a fair price" in the form. Only verified students can post.',
    links: [{ to: '/listings/new', label: 'Sell an item' }],
  },
  {
    id: 'pay',
    keys: ['pay', 'paying', 'payment', 'wallet', 'balance', 'money', 'checkout', 'buy now', 'how to buy', 'how do i buy', 'purchase', 'top up', 'refund'],
    answer:
      'Payments on WeReUse use demo money - nothing real is charged. Your wallet shows your balance and history. Press "Buy now" on an item, choose one of the seller\'s pickup spots and confirm. You can also pay from the chat: after the seller accepts your price offer, you pay the agreed price. Only an admin can add balance.',
    links: [
      { to: '/wallet', label: 'My wallet' },
      { to: '/orders', label: 'My orders' },
    ],
  },
  {
    id: 'chat',
    keys: ['message', 'messages', 'chat', 'contact the seller', 'contact seller', 'talk to the seller', 'offer', 'bargain', 'negotiate', 'haggle', 'encrypted'],
    answer:
      'Open an item and press "Message seller" to start a private chat. There you can send a price offer (or an exchange offer); the seller accepts or declines. Chats between students are end-to-end encrypted, and no email or phone number is shown.',
    links: [{ to: '/messages', label: 'My messages' }],
  },
  {
    id: 'pickup',
    keys: ['pickup', 'pick up', 'collect', 'meet', 'meeting', 'meeting place', 'location', 'map', 'where to meet', 'near me', 'delivery', 'deliver'],
    answer:
      'Items are collected in person - there is no delivery. Sellers pin their pickup spots on the map, and you choose one when you pay. The Map page shows every shared spot, with "Near me" to find the closest ones.',
    links: [{ to: '/map', label: 'Open the map' }],
  },
  {
    id: 'price',
    keys: ['fair price', 'price check', 'worth', 'how much should', 'what price', 'good price', 'right price', 'estimate'],
    answer:
      'Every item for sale has a price check from me: the fair range for similar items, the typical price and whether the asking price is a good deal. Selling? Press "Ask WeReUse AI Assistant for a fair price" in the item form.',
    links: [{ to: '/listings', label: 'Browse items' }],
  },
  {
    id: 'orders',
    keys: ['order', 'orders', 'my purchase', 'bought', 'sold', 'sales', 'receipt'],
    answer: 'The Orders page lists what you bought and what you sold. After a purchase you can rate the seller there.',
    links: [{ to: '/orders', label: 'My orders' }],
  },
  {
    id: 'mine',
    keys: ['my items', 'my listing', 'my listings', 'edit my item', 'edit an item', 'delete my item', 'remove my item', 'close my item', 'mark as sold', 'reopen'],
    answer: 'Go to My listings to edit, close, re-open or delete your items.',
    links: [{ to: '/listings/mine', label: 'My listings' }],
  },
  {
    id: 'rating',
    keys: ['rate', 'rating', 'ratings', 'review', 'reviews', 'stars', 'feedback'],
    answer:
      'Open a student\'s profile to give 1-5 stars and an optional comment (one rating per student, which you can change). After a purchase you can also rate the seller on the Orders page.',
    links: [{ to: '/orders', label: 'My orders' }],
  },
  {
    id: 'report',
    keys: ['report', 'scam', 'scammed', 'scammer', 'fraud', 'cheat', 'cheated', 'complaint', 'complain', 'fake', 'harass', 'abuse', 'problem with', 'not received'],
    answer:
      'Sorry to hear that. To report a student, open their profile (or the item) and press "Report user" - only admins see it. For a scam, a money problem or a bug, use the complaint box on the Help page. Admins reply there and you get a notification.',
    links: [
      { to: '/support', label: 'Help & complaints' },
      { to: '/support/chat', label: 'Chat with support' },
    ],
  },
  {
    id: 'support',
    keys: ['support', 'contact', 'admin', 'admins', 'human', 'customer service', 'help desk', 'talk to someone'],
    answer: 'You can chat with the WeReUse admin team on the Support page - also before your account is verified.',
    links: [{ to: '/support/chat', label: 'Chat with support' }],
  },
  {
    id: 'password',
    keys: ['password', 'forgot', 'reset', 'log in', 'login', 'locked', 'lock', 'sign in', 'cannot log in', "can't log in"],
    answer:
      'Forgot your password? Press "Forgot password?" on the login page: you get a 6-digit code by email to set a new one. After 3 wrong passwords, logins pause for 30 minutes (then 3 hours, then 24 hours); a password reset ends the lock.',
    links: [{ to: '/forgot-password', label: 'Reset my password' }],
  },
  {
    id: 'account',
    keys: ['profile', 'account', 'change my name', 'change name', 'change email', 'email', 'photo', 'avatar', 'department', 'batch', 'delete my account'],
    answer:
      'On your profile you can change your name, department, batch, profile photo, email (confirmed with a code) and password. Your registration number and ID card photo cannot be changed.',
    links: [{ to: '/profile', label: 'My profile' }],
  },
  {
    id: 'safety',
    keys: ['safe', 'safety', 'trust', 'trusted', 'secure', 'tips', 'careful'],
    answer:
      'Everyone on WeReUse has shown a real university ID. Still: meet at a pickup spot on campus in daylight, check the item before you pay, keep the conversation in the WeReUse chat, and report anyone who asks for money outside the app.',
    links: [{ to: '/map', label: 'Pickup spots' }],
  },
  {
    id: 'about',
    keys: ['what is wereuse', 'about wereuse', 'who can use', 'how does wereuse work', 'how does it work', 'how it works'],
    answer:
      'WeReUse is a marketplace only for university students: sell, swap or give away books, gadgets and hostel gear, and deal with people who have shown a real university ID.',
    links: [{ to: '/about', label: 'About WeReUse' }],
  },
  {
    id: 'categories',
    keys: ['category', 'categories', 'what can i sell', 'what can i buy', 'what kind of item', 'what items'],
    answer: 'Items are sorted into categories:',
    links: [{ to: '/listings', label: 'Browse items' }],
  },
  {
    id: 'me',
    keys: ['who are you', 'what are you', 'what can you do', 'your name', 'are you a bot', 'are you human', 'help me', 'help'],
    answer:
      'I am WeReUse AI Assistant. Describe what you need and I will find matching items - for example "a calculator for engineering under 1500" or "free books". You can also ask me how WeReUse works: verification, selling, paying, pickup, safety and more.',
    links: [],
  },
];

// ---------------------------------------------------------------------------------------------------
// Words for searching
// ---------------------------------------------------------------------------------------------------
const STOP = new Set(
  `a an the i me my mine we us our you your it its is are was were be been am do does did doing have has had
   to of in on at for from with without by about as into onto over under below above than then and or but not no
   any some this that these those there here what which who whom whose where when why how can could would should
   will shall may might must please pls plz just only also too very really quite so much many more most less few
   want wanted wanting need needed needs needing looking look find finding search searching show showing give get
   getting got buy buying purchase purchasing sell selling sale available there anyone someone somebody something
   thing things item items stuff one ones like love hi hello hey thanks thank good nice cheap cheaper cheapest
   affordable budget price priced cost costs costing taka tk bdt within max maximum min minimum least around
   approx approximately between upto up range less lower higher new used old second hand secondhand condition
   best better great fine ok okay kindly bro sir maam apu vai bhai type kind sort student students campus
   university hostel please available urgent urgently asap today tomorrow free donate donation donated giveaway
   exchange swap trade trading brand unused sealed mint fair poor expensive latest newest recent lowest highest`
    .split(/\s+/)
    .filter(Boolean)
);

// words that mean the same item (both directions are tried)
const SYNONYMS = [
  ['phone', 'mobile', 'smartphone', 'cellphone', 'iphone', 'android'],
  ['laptop', 'notebook', 'macbook', 'computer'],
  ['pc', 'desktop', 'computer'],
  ['book', 'textbook', 'novel'],
  ['bicycle', 'bike', 'cycle'],
  ['headphone', 'headphones', 'headset', 'earphone', 'earphones', 'earbuds', 'airpods'],
  ['charger', 'adapter'],
  ['fridge', 'refrigerator'],
  ['table', 'desk'],
  ['chair', 'stool'],
  ['bag', 'backpack'],
  ['shoe', 'shoes', 'sneaker', 'sneakers'],
  ['shirt', 'tshirt', 't-shirt', 'tee'],
  ['tv', 'television', 'monitor'],
  ['calculator', 'calc'],
  ['mattress', 'bed'],
  ['lamp', 'light'],
  ['tab', 'tablet', 'ipad'],
  ['watch', 'smartwatch'],
  ['speaker', 'speakers', 'bluetooth speaker'],
  ['guitar', 'ukulele'],
  ['mouse', 'mice'],
  ['keyboard', 'keyboards'],
  ['cooker', 'rice cooker'],
  ['kettle', 'electric kettle'],
  ['iron', 'clothes iron'],
];
const SYNONYM_OF = new Map();
for (const group of SYNONYMS) for (const w of group) SYNONYM_OF.set(w, [...new Set([...(SYNONYM_OF.get(w) || []), ...group])]);

const stem = (w) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('es') && /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

// ---------------------------------------------------------------------------------------------------
// Prices: "under 5k", "below ৳3,000", "between 2000 and 5000", "1k-2k", "around 800", "budget 1500"
// ---------------------------------------------------------------------------------------------------
const NUM = '(?:৳\\s*)?(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*(k|thousand|hajar|hazar)?\\s*(?:tk|taka|bdt|৳)?';
const toAmount = (n, k) => {
  const v = parseFloat(String(n).replace(/,/g, ''));
  return Math.round(k ? v * 1000 : v);
};

function parsePrice(text) {
  let m;
  if ((m = text.match(new RegExp(`(?:between|from)\\s+${NUM}\\s*(?:and|to|-|–)\\s*${NUM}`)))) {
    const a = toAmount(m[1], m[2]);
    const b = toAmount(m[3], m[4] || m[2]);
    return { minPrice: Math.min(a, b), maxPrice: Math.max(a, b), raw: m[0] };
  }
  if ((m = text.match(new RegExp(`${NUM}\\s*(?:-|–|to)\\s*${NUM}`))) && (m[2] || m[4] || /tk|taka|৳|bdt/.test(m[0]) || /price|budget|cost/.test(text))) {
    const a = toAmount(m[1], m[2] || m[4]);
    const b = toAmount(m[3], m[4]);
    return { minPrice: Math.min(a, b), maxPrice: Math.max(a, b), raw: m[0] };
  }
  if ((m = text.match(new RegExp(`(?:under|below|less than|lower than|cheaper than|within|max(?:imum)?|up ?to|not more than|no more than|at most|budget(?: is| of)?|<=?)\\s*${NUM}`)))) {
    return { maxPrice: toAmount(m[1], m[2]), raw: m[0] };
  }
  if ((m = text.match(new RegExp(`(?:over|above|more than|higher than|at least|min(?:imum)?|starting (?:at|from)|>=?)\\s*${NUM}`)))) {
    return { minPrice: toAmount(m[1], m[2]), raw: m[0] };
  }
  if ((m = text.match(new RegExp(`(?:around|about|approx(?:imately)?|roughly|near|~)\\s*${NUM}`)))) {
    const v = toAmount(m[1], m[2]);
    return { minPrice: Math.round(v * 0.75), maxPrice: Math.round(v * 1.25), raw: m[0] };
  }
  // "a phone 5000 tk", "৳800", "laptop 30k" - a plain amount with a currency (or "k"): the most they want to pay
  if (
    (m = text.match(/৳\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand)?/)) ||
    (m = text.match(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand|hajar|hazar)?\s*(?:tk|taka|bdt|৳)\b/)) ||
    (m = text.match(/\b(\d+(?:\.\d+)?)\s*(k)\b/))
  ) {
    return { maxPrice: toAmount(m[1], m[2]), raw: m[0] };
  }
  return {};
}

const CONDITION_PHRASES = [
  { re: /\b(brand new|unused|sealed|boxed|intact|new condition|condition new)\b/, value: ['new'] },
  { re: /\b(like new|like-new|mint|almost new|barely used|as good as new)\b/, value: ['new', 'like_new'] },
  { re: /\b(good condition|good shape|working condition|works fine|works well)\b/, value: ['new', 'like_new', 'good'] },
  { re: /\b(fair condition|okay condition|ok condition)\b/, value: ['new', 'like_new', 'good', 'fair'] },
];

const has = (text, phrase) => new RegExp(`(^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?=$|[^a-z0-9])`).test(text);

/**
 * Turns a student's message into a plan.
 * @param {string} message
 * @param {{ categories?: {id: string, name: string}[] }} context  the active categories
 * @returns {{ intent: 'greeting'|'thanks'|'help'|'search'|'unknown', topic?: object, search?: object }}
 */
function understand(message, { categories = [] } = {}) {
  const text = plain(message).replace(/\s+/g, ' ').trim();
  const bare = text.replace(/[^a-z\s']/g, ' ').replace(/\s+/g, ' ').trim();

  if (!bare && !/\d/.test(text)) return { intent: 'unknown' };
  if (/^(hi+|hello+|hey+|hiya|salam|assalamu ?alaikum|assalamualaikum|good (morning|afternoon|evening)|yo)( (there|wereuse|assistant|bot))?[!. ]*$/.test(bare)) {
    return { intent: 'greeting' };
  }
  if (/^(thanks?( you)?|thank u|thx|ty|ok(ay)? thanks?|great( thanks)?|perfect|nice|cool|got it|dhonnobad)[!. ]*$/.test(bare)) return { intent: 'thanks' };

  // ---- help topics ----
  let topic = null;
  let topicScore = 0;
  for (const t of HELP) {
    const score = t.keys.reduce((n, k) => n + (has(text, k) ? (k.includes(' ') ? 2 : 1) : 0), 0);
    if (score > topicScore) {
      topic = t;
      topicScore = score;
    }
  }
  // a question about how WeReUse works ("how do I pay?", "what is ...", "can I ...") - not "any bikes?"
  const howQuestion =
    /^(how|why|what (is|are|if|does|do|happens|can)|where (do|can|is|are)|when (do|does|will|can)|who (can|is|are)|can i|could i|do i|should i|am i|is it|explain|tell me (about|how))\b/.test(bare) ||
    /\b(how (do|can|does|to|long|much is)|what happens)\b/.test(bare);
  // "I want to sell my bike" / "how do I post" is about selling, not a search for bikes
  const wantsToSell =
    /\b(i|we) (want|wanna|would like|need|am trying|plan|am planning) to (sell|post|list|donate|give away|exchange|swap)\b/.test(bare) ||
    /\b(sell|post|list|donate|give away|giveaway) (my|our)\b/.test(bare);
  if (wantsToSell) return { intent: 'help', topic: HELP.find((t) => t.id === 'sell') };

  // ---- search ----
  const price = parsePrice(text);
  let rest = price.raw ? text.replace(price.raw, ' ') : text;

  let type;
  if (/\b(free|for free|donat(e|ed|ion)|give ?away|giving away)\b/.test(rest)) type = 'donate';
  else if (/\b(exchange|swap|trade|barter)\b/.test(rest)) type = 'exchange';
  else if (/\bfor sale\b/.test(rest) || price.minPrice !== undefined || price.maxPrice !== undefined) type = 'sell';

  let condition;
  for (const c of CONDITION_PHRASES) {
    if (c.re.test(rest)) {
      condition = c.value;
      rest = rest.replace(c.re, ' ');
      break;
    }
  }

  let sort = 'relevance';
  if (/\b(cheapest|lowest price|low price|cheap first|least expensive|cheaper)\b/.test(rest)) sort = 'price_asc';
  else if (/\b(most expensive|highest price|expensive first)\b/.test(rest)) sort = 'price_desc';
  else if (/\b(newest|latest|recent|just posted|new arrivals?)\b/.test(rest)) sort = 'newest';

  // a category named in the message ("electronics", "books")
  let category = null;
  let categoryWords = [];
  for (const c of categories) {
    const name = plain(c.name);
    const variants = [...new Set([name, stem(name), ...name.split(/[^a-z]+/).filter((w) => w.length >= 4).flatMap((w) => [w, stem(w)])])];
    if (variants.some((v) => v && has(rest, v))) {
      category = c;
      categoryWords = variants.map(stem); // the category itself is the filter: these words are not searched in titles
      break;
    }
  }

  const words = [];
  for (const raw of rest.replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)) {
    const w = raw.replace(/^-+|-+$/g, '');
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue;
    if (topic && topic.keys.some((k) => !k.includes(' ') && (k === w || stem(k) === stem(w)))) continue;
    if (categoryWords.includes(stem(w))) continue;
    if (!words.includes(w)) words.push(w);
  }
  const keywords = words.slice(0, MAX_KEYWORDS);

  const hasFilters = Boolean(type || condition || category || price.minPrice !== undefined || price.maxPrice !== undefined || sort !== 'relevance');
  const searchSignal =
    /\b(find|looking for|look for|search|show me|need|want|wanna|buy|get me|any|anyone (selling|has)|for sale|available|recommend|suggest)\b/.test(bare) ||
    hasFilters;

  // a question about WeReUse ("how do I pay?") is answered; a description of an item is searched
  if (topic && (howQuestion || (keywords.length === 0 && !hasFilters))) return { intent: 'help', topic };
  if ((keywords.length > 0 || hasFilters) && (searchSignal || !topic)) {
    return {
      intent: 'search',
      search: {
        keywords,
        terms: keywords.map((k) => [...new Set([stem(k), ...(SYNONYM_OF.get(k) || SYNONYM_OF.get(stem(k)) || []).map(stem)])]),
        minPrice: price.minPrice,
        maxPrice: price.maxPrice,
        type,
        condition,
        category,
        sort,
      },
    };
  }
  if (topic) return { intent: 'help', topic };
  return { intent: 'unknown' };
}

/** The /listings address that shows the same search on the browse page. */
function browseLink(search) {
  const q = new URLSearchParams();
  if (search.keywords.length) q.set('search', search.keywords.slice(0, 2).join(' '));
  if (search.category) q.set('category', search.category.id);
  if (search.type) q.set('type', search.type);
  if (search.condition) q.set('condition', search.condition.join(','));
  if (search.minPrice !== undefined) q.set('minPrice', String(search.minPrice));
  if (search.maxPrice !== undefined) q.set('maxPrice', String(search.maxPrice));
  if (search.sort === 'price_asc' || search.sort === 'price_desc') q.set('sort', search.sort);
  const s = q.toString();
  return s ? `/listings?${s}` : '/listings';
}

const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;

/** "laptop under ৳30,000, like new" - what was understood, for the reply */
function describeSearch(search) {
  const parts = [];
  if (search.keywords.length) parts.push(`"${search.keywords.join(' ')}"`);
  if (search.category) parts.push(`in ${search.category.name}`);
  if (search.type === 'donate') parts.push('for free');
  if (search.type === 'exchange') parts.push('to exchange');
  if (search.minPrice !== undefined && search.maxPrice !== undefined) parts.push(`${taka(search.minPrice)}-${taka(search.maxPrice)}`);
  else if (search.maxPrice !== undefined) parts.push(`up to ${taka(search.maxPrice)}`);
  else if (search.minPrice !== undefined) parts.push(`from ${taka(search.minPrice)}`);
  if (search.condition) parts.push(search.condition.length === 1 ? 'brand new' : search.condition.includes('fair') ? 'fair condition or better' : search.condition.includes('good') ? 'good condition or better' : 'like new');
  return parts.join(', ') || 'items';
}

/** How well an item matches: each keyword (or synonym) in the title counts 3, in the description 1. */
function relevance(listing, terms) {
  const title = plain(listing.title);
  const body = plain(listing.description);
  let score = 0;
  let matched = 0;
  for (const group of terms) {
    const inTitle = group.some((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title));
    const inBody = !inTitle && group.some((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(body));
    if (inTitle) score += 3;
    if (inBody) score += 1;
    if (inTitle || inBody) matched += 1;
  }
  return { score, matched };
}

const SUGGESTIONS = ['Find a used laptop under 30k', 'Free books', 'How do I get verified?', 'How does payment work?'];

module.exports = { understand, browseLink, describeSearch, relevance, parsePrice, HELP, SUGGESTIONS, taka };
