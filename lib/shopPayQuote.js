import { getCheckoutProductById, BOOTY_DUO_AD_OFFER, FREE_GIFT as GIFT, FREE_GIFT_THRESHOLD } from './products';
import { shippingFor } from './shipping';
import { getDiscounts } from './discountsStore';
import { findCheckoutFallbackDiscount } from './checkoutFallbackDiscount';
import { findPromo } from './promos';
import { bogoDiscountCents, BOGO_CODE, BOGO_BLOCKED } from './newYearBogo';
import { findUniqueDiscount } from './uniqueDiscounts';

export const STORE_KEY = 'anese';
const cents = n => Math.round(Number(n) * 100);

export async function quoteShopPayCart(cart, code, freeShipping = false) {
  if (!Array.isArray(cart) || !cart.length || cart.length > 30) throw new Error('Your cart is empty or too large.');
  const seen = new Set();
  const items = cart.map(line => {
    const product = line.id === GIFT.id ? GIFT : getCheckoutProductById(line.id);
    if (!product || product.archived || seen.has(line.id)) throw new Error('An item is no longer available. Refresh your cart.');
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 20) throw new Error('Invalid item quantity.');
    seen.add(line.id);
    if (product.id === GIFT.id && line.quantity !== 1) throw new Error('Only one free gift is available per order.');
    // Keep the storefront-only offer ID out of fulfillment and Meta Purchase.
    // In a mixed cart the price lines stay separate, even though both pack the same Duo.
    return {
      id: product.catalogId || product.id,
      ...(product.catalogId ? { offerId: product.id } : {}),
      name: product.name,
      price: product.id === GIFT.id ? 0 : product.price,
      quantity: line.quantity,
    };
  });
  const subtotalCents = items.reduce((n, i) => n + cents(i.price) * i.quantity, 0);
  if (items.some(i => i.id === GIFT.id) && subtotalCents < cents(FREE_GIFT_THRESHOLD)) throw new Error('The free gift requires a qualifying cart.');
  let match = null;
  if (code != null && typeof code !== 'string') throw new Error('Use one discount code per order.');
  const cleanCode = (code || '').trim().toUpperCase();
  const automaticCents = bogoDiscountCents(items);
  if (automaticCents) {
    if (cleanCode && cleanCode !== BOGO_CODE) throw new Error(BOGO_BLOCKED);
    match = { code: BOGO_CODE, type: 'fixed', value: automaticCents / 100 };
  } else if (cleanCode) {
    if (cleanCode === BOGO_CODE) throw new Error('Your BOGO offer is no longer available for this cart. Refresh checkout.');
    const checkoutOffer = findCheckoutFallbackDiscount(cleanCode);
    if (checkoutOffer && (process.env.ANESE_CHECKOUT_FALLBACK === 'false' || seen.has(BOOTY_DUO_AD_OFFER.id))) {
      throw new Error('This checkout offer cannot be combined with the Booty Duo special price or is no longer available.');
    }
    match = checkoutOffer || findPromo(cleanCode) || (await getDiscounts()).find(d => d.code.toUpperCase() === cleanCode) || await findUniqueDiscount(cleanCode);
    if (!match) throw new Error('That discount code is no longer valid.');
  }
  const discountCents = match ? Math.min(subtotalCents, Math.max(0, match.type === 'percent'
    ? Math.round(subtotalCents * Number(match.value) / 100) : cents(match.value))) : 0;
  // The same publicly offered free-shipping perk as the regular checkout.
  const shippingCents = cents(shippingFor(subtotalCents / 100));
  const total = (subtotalCents - discountCents + shippingCents) / 100;
  if (!Number.isFinite(total) || total <= 0) throw new Error('Shop Pay requires a positive order total.');
  return { items, subtotal: subtotalCents / 100, discount: discountCents / 100, discountCode: match?.code || '', shipping: shippingCents / 100, total };
}
