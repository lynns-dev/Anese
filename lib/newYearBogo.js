import { getCheckoutProductById } from './products';

// 12/26 through the end of January 4 Pacific (midnight January 5 = 08:00 UTC).
export const BOGO_START = Date.UTC(2026, 11, 26, 8);
export const BOGO_END = Date.UTC(2027, 0, 5, 8);
export const BOGO_CODE = 'NYE-BOGO-2026';
export const BOGO_LABEL = 'New Year BOGO 50% Off';
export const BOGO_BLOCKED = 'Your automatic BOGO 50% off is already applied. Discount codes cannot be combined with this offer.';
export const BOGO_BANNER = 'NEW YEAR SALE EXTENDED: BUY ONE, GET ONE 50% OFF • Regular-priced items • Automatic • No extra codes • Ends Jan 4';
export const BOGO_SHORT = 'BOGO 50% OFF · AUTO · NO EXTRA CODES';
export const BOGO_TERMS = 'Mix and match regular-priced products. Every second item is half off (equal or lesser value). Bundles and free gifts excluded. Ends Jan 4, 11:59 pm PT. Cannot be combined with discount codes.';

export function isBogoLive(now = Date.now()) {
  return Number(now) >= BOGO_START && Number(now) < BOGO_END;
}

export function isBogoDiscount(discount) { return discount?.code === BOGO_CODE; }

// Work in cents, and derive prices/eligibility from the same product catalog
// used for payment validation. Higher-priced units pair first so the shopper
// receives the maximum qualifying equal-or-lesser-value discount.
export function bogoDiscountCents(cart, now = Date.now()) {
  if (!isBogoLive(now) || !Array.isArray(cart)) return 0;
  const units = [];
  for (const line of cart) {
    const product = getCheckoutProductById(line?.offerId || line?.id);
    const quantity = line?.quantity;
    if (!product || product.archived || product.category === 'gift' || product.category === 'bundle'
      || product.catalogId || product.originalPrice > product.price || !Number.isInteger(quantity) || quantity <= 0 || quantity > 20) continue;
    const price = Math.round(product.price * 100);
    if (price > 0) for (let i = 0; i < quantity; i++) units.push(price);
  }
  units.sort((a, b) => b - a);
  let discount = 0;
  for (let i = 1; i < units.length; i += 2) discount += Math.round(units[i] / 2);
  return discount;
}

export function automaticBogo(cart, now = Date.now()) {
  const cents = bogoDiscountCents(cart, now);
  return cents ? { code: BOGO_CODE, type: 'fixed', value: cents / 100, automatic: true } : null;
}
