'use strict';
/**
 * WeReUse AI Assistant - the knowledge the training data is generated from.
 *
 * Each entry is a kind of item students sell, with typical NEW prices in Bangladesh (taka),
 * brands/models that make it cheaper or dearer, and how fast it loses value per year of use.
 * generateDataset.js turns these into thousands of realistic second-hand sales.
 *
 *   group   which broad category it belongs to (see GROUPS)
 *   names   ways students write the item in a title
 *   new     [min, max] price of a new one, before brand / extras
 *   brands  [name, price factor]  ("" = no brand; "A|B" = students write it either way)
 *   extras  [text, price factor]  optional words that change the price ("with charger", "16GB RAM")
 *   decay   value lost per year of use (0.2 = about 18% a year)
 */

// Broad groups, and the words that put an admin-made category (any name) into a group
const GROUPS = {
  books: { label: 'Books', match: /book|novel|text|academic|study|course|note/i },
  electronics: { label: 'Electronics', match: /electr|gadget|phone|mobile|laptop|computer|pc|tech|device|camera|accessor/i },
  furniture: { label: 'Furniture', match: /furnit|table|chair|bed|room|hostel|dorm/i },
  clothing: { label: 'Clothing', match: /cloth|fashion|wear|dress|shoe|bag|apparel/i },
  sports: { label: 'Sports', match: /sport|fitness|gym|game|outdoor|cycle|bike/i },
  stationery: { label: 'Stationery', match: /station|lab|instrument|drawing|art|craft|supply|supplies/i },
  home: { label: 'Home & Kitchen', match: /home|kitchen|appliance|household|living/i },
  music: { label: 'Music', match: /music|guitar|instrument/i },
  other: { label: 'Other', match: /$^/ },
};

/** Any category name -> one of the GROUPS keys ("Lab Equipment" -> stationery, "Mobiles" -> electronics) */
function groupOf(categoryName) {
  const name = String(categoryName || '');
  for (const [key, g] of Object.entries(GROUPS)) if (key !== 'other' && g.match.test(name)) return key;
  return 'other';
}

// Phones and laptops are described model by model in devices.js.
const CATALOG = [
  // ---------------- books ----------------
  { group: 'books', names: ['calculus textbook', 'calculus book'], new: [900, 1400], brands: [['Thomas', 1.1], ['Anton', 1], ['', 0.9]], extras: [['14th edition', 1.1], ['original print', 1.25], ['photocopy', 0.45]], decay: 0.08 },
  { group: 'books', names: ['physics book', 'physics textbook'], new: [900, 1600], brands: [['Halliday Resnick', 1.15], ['', 0.9]], extras: [['10th edition', 1.1], ['photocopy', 0.45]], decay: 0.08 },
  { group: 'books', names: ['c programming book', 'programming book'], new: [350, 700], brands: [['Tamim Shahriar', 1], ['Herbert Schildt', 1.3], ['', 0.9]], extras: [['new print', 1.1]], decay: 0.1 },
  { group: 'books', names: ['data structures book', 'algorithms book'], new: [600, 1500], brands: [['Cormen', 1.4], ['Seymour Lipschutz', 1], ['', 0.85]], extras: [['photocopy', 0.45]], decay: 0.08 },
  { group: 'books', names: ['ielts book', 'ielts cambridge book'], new: [400, 900], brands: [['Cambridge', 1.1], ['', 0.9]], extras: [['full set', 2.6], ['with cd', 1.1]], decay: 0.12 },
  { group: 'books', names: ['novel', 'story book'], new: [200, 450], brands: [['Humayun Ahmed', 1.05], ['Harry Potter', 1.4], ['', 1]], extras: [['hardcover', 1.5], ['box set', 3.5]], decay: 0.1 },
  { group: 'books', names: ['engineering drawing book', 'drawing book'], new: [350, 650], brands: [['', 1]], extras: [], decay: 0.1 },
  { group: 'books', names: ['admission guide', 'question bank'], new: [300, 650], brands: [['Udvash', 1.1], ['', 1]], extras: [['latest edition', 1.15]], decay: 0.35 },

  // ---------------- electronics ----------------
  { group: 'electronics', names: ['monitor'], new: [9000, 16000], brands: [['Dell', 1.1], ['Samsung', 1.05], ['LG', 1.05], ['Asus', 1.1], ['Walton', 0.75]], extras: [['24 inch', 1.15], ['27 inch', 1.5], ['144hz', 1.5], ['ips', 1.1]], decay: 0.18 },
  { group: 'electronics', names: ['headphones', 'headphone'], new: [1500, 4000], brands: [['Sony', 1.6], ['JBL', 1.3], ['Fantech', 0.7], ['Havit', 0.6], ['', 0.6]], extras: [['wireless', 1.4], ['noise cancelling', 2.5], ['gaming', 1.1]], decay: 0.3 },
  { group: 'electronics', names: ['earbuds', 'tws earbuds'], new: [1200, 3500], brands: [['QCY', 0.8], ['Realme Buds|Realme', 1], ['Samsung Galaxy Buds|Galaxy Buds', 2.8], ['Apple AirPods|AirPods', 6], ['', 0.6]], extras: [['with case', 1.05], ['anc', 1.5]], decay: 0.35 },
  { group: 'electronics', names: ['keyboard', 'mechanical keyboard'], new: [800, 3000], brands: [['Logitech', 1.3], ['Fantech', 0.9], ['A4tech', 0.7], ['Redragon', 1.1]], extras: [['rgb', 1.3], ['wireless', 1.3], ['mechanical', 1.7]], decay: 0.2 },
  { group: 'electronics', names: ['mouse', 'gaming mouse'], new: [350, 1500], brands: [['Logitech', 1.4], ['A4tech', 0.8], ['Fantech', 0.9], ['Razer', 2.8]], extras: [['wireless', 1.3], ['rgb', 1.2]], decay: 0.25 },
  { group: 'electronics', names: ['power bank'], new: [1200, 2500], brands: [['Xiaomi', 1.1], ['Anker', 1.4], ['Baseus', 1.2], ['', 0.7]], extras: [['20000mah', 1.35], ['10000mah', 1], ['fast charging', 1.15]], decay: 0.3 },
  { group: 'electronics', names: ['scientific calculator', 'calculator'], new: [1600, 2200], brands: [['Casio fx-991ES|fx-991ES|Casio 991ES', 1], ['Casio fx-991EX|fx-991EX|Casio 991EX', 1.3], ['Casio fx-100MS|fx-100MS', 0.7], ['', 0.5]], extras: [['original', 1.1]], decay: 0.12 },
  { group: 'electronics', names: ['router', 'wifi router'], new: [1500, 3500], brands: [['TP-Link', 1], ['Tenda', 0.8], ['Xiaomi', 1.1]], extras: [['dual band', 1.4], ['gigabit', 1.4]], decay: 0.25 },
  { group: 'electronics', names: ['smartwatch', 'smart watch'], new: [2500, 6000], brands: [['Xiaomi Mi Band|Mi Band', 0.8], ['Amazfit', 1.4], ['Samsung Galaxy Watch|Galaxy Watch', 4.5], ['Apple Watch|iWatch', 7], ['', 0.6]], extras: [['with charger', 1]], decay: 0.35 },
  { group: 'electronics', names: ['pen drive', 'usb flash drive'], new: [450, 900], brands: [['Sandisk', 1.1], ['Transcend', 1], ['HP', 1]], extras: [['64gb', 1.4], ['128gb', 2], ['32gb', 1]], decay: 0.2 },
  { group: 'electronics', names: ['external hard disk', 'portable hdd'], new: [5500, 7500], brands: [['WD', 1.05], ['Seagate', 1], ['Toshiba', 0.95]], extras: [['1tb', 1], ['2tb', 1.45]], decay: 0.2 },
  { group: 'electronics', names: ['tablet'], new: [15000, 30000], brands: [['Samsung Galaxy Tab|Galaxy Tab', 1.3], ['Lenovo Tab', 0.9], ['Apple iPad|iPad', 2.4], ['Xiaomi Pad', 1.3]], extras: [['with pen', 1.15], ['wifi', 1]], decay: 0.25 },
  { group: 'electronics', names: ['dslr camera', 'camera'], new: [35000, 60000], brands: [['Canon', 1], ['Nikon', 1], ['Sony', 1.25], ['Fujifilm', 1.2]], extras: [['with kit lens', 1.1], ['body only', 0.85]], decay: 0.18 },
  { group: 'electronics', names: ['bluetooth speaker', 'speaker'], new: [1500, 4500], brands: [['JBL', 1.6], ['Xiaomi', 1], ['Microlab', 0.9], ['', 0.6]], extras: [['portable', 1], ['waterproof', 1.2]], decay: 0.25 },
  { group: 'electronics', names: ['graphics card', 'gpu'], new: [25000, 45000], brands: [['Nvidia GTX 1650|GTX 1650', 0.6], ['Nvidia RTX 3060|RTX 3060', 1.2], ['AMD RX 6600|RX 6600', 1]], extras: [['with box', 1.05]], decay: 0.25 },

  // ---------------- furniture ----------------
  { group: 'furniture', names: ['study table', 'reading table'], new: [3500, 7000], brands: [['Hatil', 1.6], ['Otobi', 1.5], ['Regal', 1.1], ['', 0.9]], extras: [['with drawer', 1.2], ['foldable', 0.9]], decay: 0.12 },
  { group: 'furniture', names: ['chair', 'study chair', 'office chair'], new: [2500, 6000], brands: [['Hatil', 1.6], ['Otobi', 1.5], ['RFL', 0.6], ['', 0.9]], extras: [['revolving', 1.4], ['plastic', 0.5]], decay: 0.15 },
  { group: 'furniture', names: ['bookshelf', 'book rack'], new: [2000, 6000], brands: [['Hatil', 1.6], ['', 1]], extras: [['wooden', 1.3], ['steel', 0.9]], decay: 0.1 },
  { group: 'furniture', names: ['mattress'], new: [5000, 11000], brands: [['Akhtar', 1.3], ['Dunlopillo', 1.6], ['', 0.9]], extras: [['single', 0.85], ['double', 1.4]], decay: 0.2 },
  { group: 'furniture', names: ['shoe rack', 'plastic rack'], new: [900, 1800], brands: [['RFL', 1], ['', 0.9]], extras: [], decay: 0.15 },

  // ---------------- clothing ----------------
  { group: 'clothing', names: ['jacket', 'winter jacket'], new: [1500, 3500], brands: [['Yellow', 1.4], ['Ecstasy', 1.3], ['Easy', 1], ['', 0.8]], extras: [['leather', 2], ['hoodie', 0.8]], decay: 0.3 },
  { group: 'clothing', names: ['sneakers', 'shoes', 'running shoes'], new: [1800, 4500], brands: [['Nike', 2.2], ['Adidas', 2], ['Bata', 0.9], ['Apex', 1], ['', 0.7]], extras: [['original', 1.3]], decay: 0.35 },
  { group: 'clothing', names: ['panjabi'], new: [1200, 3000], brands: [['Aarong', 1.6], ['Yellow', 1.3], ['', 0.9]], extras: [['eid collection', 1.1]], decay: 0.3 },
  { group: 'clothing', names: ['backpack', 'school bag', 'laptop bag'], new: [1000, 2800], brands: [['Samsonite', 2.8], ['Bata', 1], ['', 0.8]], extras: [['waterproof', 1.2], ['laptop', 1.15]], decay: 0.3 },
  { group: 'clothing', names: ['t-shirt', 'tshirt', 'polo shirt'], new: [350, 900], brands: [['Easy', 1.1], ['', 0.9]], extras: [['pack of 3', 2.6]], decay: 0.4 },

  // ---------------- sports ----------------
  { group: 'sports', names: ['cricket bat'], new: [1500, 4000], brands: [['SG', 1.3], ['SS', 1.4], ['MRF', 1.6], ['', 0.7]], extras: [['english willow', 2.5], ['kashmir willow', 1]], decay: 0.2 },
  { group: 'sports', names: ['football'], new: [800, 2000], brands: [['Nike', 1.6], ['Adidas', 1.6], ['', 0.7]], extras: [['size 5', 1]], decay: 0.35 },
  { group: 'sports', names: ['badminton racket', 'racket'], new: [1000, 3000], brands: [['Yonex', 1.7], ['Li-Ning', 1.4], ['', 0.6]], extras: [['with cover', 1.05], ['pair', 1.8]], decay: 0.25 },
  { group: 'sports', names: ['bicycle', 'cycle'], new: [12000, 22000], brands: [['Phoenix', 0.8], ['Veloce', 1.2], ['Core', 1.3], ['Duranta', 0.9], ['Trek', 2.6]], extras: [['gear', 1.3], ['26 inch', 1], ['disc brake', 1.2]], decay: 0.15 },
  { group: 'sports', names: ['dumbbell set', 'dumbbells'], new: [1500, 4000], brands: [['', 1]], extras: [['10kg', 1], ['20kg', 1.7], ['adjustable', 1.5]], decay: 0.08 },
  { group: 'sports', names: ['chess board', 'chess set'], new: [400, 1500], brands: [['', 1]], extras: [['wooden', 1.8], ['magnetic', 1.2]], decay: 0.1 },

  // ---------------- stationery / lab ----------------
  { group: 'stationery', names: ['drawing instrument box', 'geometry box'], new: [400, 900], brands: [['Staedtler', 1.5], ['Faber-Castell', 1.4], ['', 0.8]], extras: [], decay: 0.15 },
  { group: 'stationery', names: ['lab coat', 'apron'], new: [450, 800], brands: [['', 1]], extras: [['size l', 1]], decay: 0.25 },
  { group: 'stationery', names: ['t-square', 'drafter'], new: [500, 1800], brands: [['', 1]], extras: [['mini drafter', 1.5]], decay: 0.1 },
  { group: 'stationery', names: ['notebook pack', 'khata set'], new: [250, 600], brands: [['Matador', 1.1], ['', 1]], extras: [['pack of 10', 2]], decay: 0.3 },
  { group: 'stationery', names: ['multimeter', 'breadboard kit', 'arduino kit'], new: [700, 2500], brands: [['Arduino Uno|Arduino', 1.3], ['', 1]], extras: [['with sensors', 1.6]], decay: 0.15 },

  // ---------------- home & kitchen ----------------
  { group: 'home', names: ['rice cooker'], new: [2500, 4500], brands: [['Walton', 0.9], ['Miyako', 1], ['Philips', 1.5], ['Panasonic', 1.6]], extras: [['1.8 litre', 1.1]], decay: 0.18 },
  { group: 'home', names: ['electric kettle', 'kettle'], new: [1000, 2200], brands: [['Walton', 0.9], ['Miyako', 1], ['Philips', 1.5]], extras: [['steel', 1.1]], decay: 0.2 },
  { group: 'home', names: ['table fan', 'charger fan', 'rechargeable fan'], new: [2200, 4500], brands: [['Walton', 0.9], ['Vision', 0.9], ['Kennede', 1.1], ['Jamuna', 1]], extras: [['with light', 1.1]], decay: 0.25 },
  { group: 'home', names: ['desk lamp', 'study lamp', 'led lamp'], new: [600, 1800], brands: [['Xiaomi', 1.6], ['Philips', 1.4], ['', 0.7]], extras: [['rechargeable', 1.3]], decay: 0.25 },
  { group: 'home', names: ['mini fridge', 'refrigerator'], new: [15000, 30000], brands: [['Walton', 0.9], ['Singer', 1.1], ['Samsung', 1.5], ['LG', 1.5]], extras: [['mini', 0.6], ['frost free', 1.3]], decay: 0.15 },
  { group: 'home', names: ['iron', 'electric iron'], new: [1200, 2500], brands: [['Philips', 1.4], ['Walton', 0.85], ['', 0.7]], extras: [['steam', 1.4]], decay: 0.2 },
  { group: 'home', names: ['induction cooker', 'electric stove'], new: [3000, 5500], brands: [['Walton', 0.9], ['Miyako', 1], ['Prestige', 1.4]], extras: [], decay: 0.2 },

  // ---------------- music ----------------
  { group: 'music', names: ['acoustic guitar', 'guitar'], new: [4000, 9000], brands: [['Yamaha', 1.8], ['Fender', 2.2], ['Signature', 0.9], ['', 0.7]], extras: [['with bag', 1.08], ['electric', 2]], decay: 0.12 },
  { group: 'music', names: ['ukulele'], new: [2500, 4500], brands: [['Kala', 1.5], ['', 0.8]], extras: [], decay: 0.15 },
  { group: 'music', names: ['keyboard piano', 'digital piano'], new: [8000, 20000], brands: [['Casio', 1], ['Yamaha', 1.4]], extras: [['61 keys', 1], ['88 keys', 2.5]], decay: 0.15 },
];

module.exports = { GROUPS, CATALOG, groupOf };
