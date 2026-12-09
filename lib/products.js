export const PRODUCTS = [
  {
    id: 'that-booty-tho',
    name: 'That Booty Tho.',
    price: 28,
    size: '4 oz · 125ml',
    // Order: jar, sink lifestyle shot (also the hover-reveal image on
    // collection cards, see ProductVisual's images[1] swap), model shot, shower texture shot.
    images: [
      '/images/anese-product-4oz-v3.jpg',
      '/images/anese-hero-scrub-sink.webp',
      '/images/anese-that-booty-tho-sink.jpg',
      '/images/anese-that-booty-tho-model.jpg',
      '/images/anese-that-booty-tho-shower.jpg',
    ],
    category: 'scrub',
    badge: 'Bestseller',
    tagline: 'Smoother skin, no rough patches',
    subtitle: 'Perfecting scrub for booty acne and hyperpigmentation',
    description: "The scrub that's not here to \"fix\" your body — just to make it feel ridiculously good. Your booty's new hype girl.",
    longDescription: 'Perfecting Booty Scrub: finely milled walnut grain buffs away rough, uneven texture while shea, jojoba, and rosehip hydrate as you exfoliate — so you rinse off glowing, not stripped. Formulated for butt, thighs, and hips, the spots most scrubs ignore. Gritty enough to work, gentle enough for 2–3x a week.',
    notes: null,
    wear: null,
    finish: 'Smooth, soft, glowing skin',
    usage: 'On wet skin, scoop two moist fingers\' worth onto your target area. Massage in circles into booty, thighs, hips — wherever you want the glow. Rinse. Use 2–3x a week.',
    ingredients: 'Petite walnut grain, botanical extracts + oils (shea, jojoba, rosehip)',
  },
  {
    id: 'hold-my-drink',
    name: 'Hold my Drink.',
    price: 31,
    size: '4 oz · 125ml',
    images: ['/images/anese-hold-my-drink-v2.jpg'],
    // Its own category (not 'scrub') — that flag drives the booty/thighs/
    // hips-specific benefits/timeline/ritual sections and copy elsewhere on
    // the product page, which don't apply to this scent/formula.
    category: 'body-rub',
    tagline: 'Soft skin, coconut glow',
    description: 'A coconut body rub polished with sugar and botanicals — the poolside scent you\'ll want an excuse to wear year-round.',
    longDescription: 'Coconut Body Rub: sugar buffs away rough, dry texture while coconut and botanicals leave skin soft and glowing, no oily residue. A warm, sweet coconut scent that lingers just enough.',
    notes: null,
    wear: null,
    finish: 'Soft, smooth, coconut-scented skin',
    usage: 'On wet skin, scoop onto hands and massage in circles wherever you want the glow. Rinse. Use 2–3x a week.',
    ingredients: 'Sugar, coconut, botanicals',
  },
  {
    id: 'cream-dream-set',
    name: 'Cream Dream Set',
    price: 34,
    size: '4 oz · 125ml',
    images: ['/images/anese-cream-dream-jar-v2.jpg'],
    // Own category, not 'scrub' — same reasoning as hold-my-drink above:
    // this is a whipped body cream, not an exfoliating scrub, so it
    // shouldn't inherit the booty/thighs/hips-specific benefits/timeline
    // sections tied to category === 'scrub'.
    category: 'body-cream',
    tagline: 'Deep moisture, no greasy feel',
    description: 'A whipped cocoa butter cloud cream — rich, fast-absorbing, and left skin soft without the greasy weigh-down.',
    longDescription: 'Cocoa Butter Cloud Cream: cocoa butter and coconut oil whipped into a light, cloud-like texture that melts into skin on contact. Deeply moisturizing without the heavy, greasy feel of a typical body butter.',
    notes: null,
    wear: null,
    finish: 'Soft, moisturized, non-greasy skin',
    usage: 'Scoop onto hands and massage into skin anywhere you want extra moisture. Best applied right after showering, while skin is still damp.',
    ingredients: 'Cocoa butter, coconut oil',
  },
  {
    id: 'down-with-the-thickness',
    name: 'Down with the Thickness.',
    price: 35,
    size: 'One jar',
    images: ['/images/anese-down-with-the-thickness.webp'],
    category: 'mask',
    tagline: 'The pink collagen booty mask',
    subtitle: 'Collagen booty mask',
    description: 'A creamy pink collagen mask for your butt, thighs, and hips.',
    longDescription: 'Down with the Thickness. is a pink collagen booty mask that can follow your scrub or be used on its own.',
    finish: 'Soft-feeling skin',
  },
  {
    id: 'booty-duo',
    name: 'Booty Duo',
    price: 58,
    size: 'Two jars',
    images: ['/images/anese-booty-duo.webp'],
    category: 'bundle',
    tagline: 'The walnut scrub and pink collagen mask',
    subtitle: 'That Booty Tho. + Down with the Thickness.',
    description: 'Two steps for your butt, thighs, and hips. Start with That Booty Tho. walnut scrub, rinse, then follow with Down with the Thickness. pink collagen mask.',
    longDescription: 'The Booty Duo pairs the That Booty Tho. walnut scrub with the Down with the Thickness. pink collagen booty mask. Get both for $58, $5 less than buying them separately.',
  },
  {
    // Distinct id from FREE_GIFT ('gift') on purpose — sharing an id would
    // merge cart quantities between a purchased bag and the auto-added free
    // one (see lib/useCart.js's `add()`, which merges by id), scrambling
    // which line is $20 and which is $0.
    id: 'silk-bag',
    name: 'Anese Silk Bag',
    price: 20,
    size: 'one size',
    images: ['/images/vegan-silk-bag.jpg'],
    category: 'accessory',
    tagline: 'Soft, reusable, travel-ready',
    description: 'A soft, reusable vegan silk bag with a knot closure — the same one gifted free on orders over $50, also sold on its own.',
    longDescription: 'Vegan silk, gently structured with a simple knot closure instead of a zipper. Roomy enough for a full-size jar of That Booty Tho. plus the essentials — a genuinely useful case, not just packaging.',
    notes: null,
    wear: null,
    finish: null,
    usage: null,
    ingredients: null,
  },
];

// Temporarily off sale; move these records back into PRODUCTS to relist.
export const HIDDEN_PRODUCTS = [
  {
    id: 'cloud-slippers',
    name: 'Anese Cloud Slippers',
    price: 25,
    size: 'One pair · blush pink',
    images: ['/images/anese-cloud-slippers.svg'],
    category: 'accessory',
    tagline: 'A little softness for your off-duty hours',
    subtitle: 'Fluffy pink cross-strap slippers',
    description: 'Your getting-ready ritual just got softer. Plush pink slippers with fluffy crossover straps and signature anese branding.',
    longDescription: 'Meet your new stay-in essential: blush-pink, fluffy cross-strap slippers with soft, cozy footbeds and the signature anese logo. Perfect for slow mornings, post-shower lounging, and every little moment of doing absolutely nothing.',
    notes: null,
    wear: null,
    finish: null,
    usage: 'Slip on for cozy indoor lounging.',
    ingredients: null,
  },
  {
    id: 'booty-glaze',
    name: 'Booty Glaze',
    price: 26,
    size: '1.7 fl oz · 50ml',
    // Bottle, then model shot (also the hover-reveal image on collection
    // cards, see ProductVisual's images[1] swap), then texture/pour shot.
    images: [
      '/images/anese-booty-glaze.jpg',
      '/images/anese-booty-glaze-model.jpg',
      '/images/anese-booty-glaze-pour.jpg',
    ],
    // Own category, not 'scrub' — a leave-on serum, so it shouldn't inherit
    // the scrub-specific benefits/timeline sections tied to
    // category === 'scrub' (same reasoning as hold-my-drink below).
    category: 'serum',
    tagline: 'Smooth, glowy finish',
    subtitle: 'Booty perfecting serum',
    description: 'A lightweight booty-perfecting serum — the glow step after your scrub.',
    longDescription: 'Booty Glaze is a lightweight serum for butt, thighs, and hips that sinks in fast and leaves skin looking smooth, even, and glowy. Use it on its own, or after That Booty Tho. to finish the full routine.',
    notes: null,
    wear: null,
    finish: 'Smooth, glowy skin',
    usage: 'Smooth a few drops onto clean, dry skin — booty, thighs, hips. Use daily, or right after scrubbing with That Booty Tho.',
    ingredients: null,
  },
  {
    id: 'glazed-set',
    name: 'The Glazed Set',
    price: 57,
    size: 'Booty Glaze 1.7 fl oz · 50ml + That Booty Tho. 4oz · 125ml',
    images: ['/images/anese-glazed-set-v3.jpg'],
    // Own category, not 'scrub' — this is a two-product bundle (serum +
    // scrub), so it shouldn't inherit the booty/thighs/hips scrub-specific
    // benefits/timeline sections tied to category === 'scrub', same
    // reasoning as hold-my-drink/cream-dream-set above.
    category: 'bundle',
    tagline: 'Smooth, glowing skin — full routine',
    description: 'The full routine: Booty Glaze serum to smooth and glow, That Booty Tho. scrub to buff away texture — together for less than buying each on its own.',
    longDescription: 'The Glazed Set pairs Booty Glaze (a lightweight booty-perfecting serum) with That Booty Tho. (the cult-favorite walnut grain scrub) — scrub to exfoliate, serum to finish. Everything you need for the full routine, bundled at a better price than buying separately.',
    notes: null,
    wear: null,
    finish: 'Smooth, soft, glowing skin',
    usage: 'Scrub 2–3x a week with That Booty Tho. on wet skin, rinse, then follow with Booty Glaze serum on dry skin.',
    ingredients: null,
  },
];

// Auto-added to the cart once the subtotal crosses FREE_GIFT_THRESHOLD (see
// lib/useCart.js) — deliberately not part of PRODUCTS so it never shows up
// in the shop grid or search. price is its real/original value; it's always
// added with price: 0 (see lib/useCart.js) so it rings up free.
export const FREE_GIFT = {
  id: 'gift',
  name: 'Anese Silk Bag',
  price: 20,
  size: 'one size',
  images: ['/images/vegan-silk-bag.jpg'],
  category: 'gift',
};

export const FREE_GIFT_THRESHOLD = 50;

export const getProductById = (id) => PRODUCTS.find((p) => p.id === id);
// A separate checkout line ID keeps the paid landing price isolated from the
// public catalog. Never add this entry to PRODUCTS (shop, sitemap and PDPs).
export const BOOTY_DUO_AD_OFFER_PATH = '/offer/booty-duo';
export const BOOTY_DUO_AD_PERCENT_OFF = 30;
const REGULAR_BOOTY_DUO = getProductById('booty-duo');
const duoRegularCents = Math.round(REGULAR_BOOTY_DUO.price * 100);
export const BOOTY_DUO_AD_OFFER = {
  ...REGULAR_BOOTY_DUO,
  id: 'booty-duo-ad-offer',
  catalogId: REGULAR_BOOTY_DUO.id,
  price: Math.round(duoRegularCents * (100 - BOOTY_DUO_AD_PERCENT_OFF) / 100) / 100,
  originalPrice: REGULAR_BOOTY_DUO.price,
  longDescription: REGULAR_BOOTY_DUO.description,
};

export function getCheckoutProductById(id) {
  return id === BOOTY_DUO_AD_OFFER.id ? BOOTY_DUO_AD_OFFER : getProductById(id);
}
export const getProductsByCategory = (category) => PRODUCTS.filter((p) => p.category === category);
export const getFeaturedProducts = () => PRODUCTS.slice(0, 4);
