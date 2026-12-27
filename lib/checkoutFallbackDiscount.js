import { isBogoDiscount, BOGO_LABEL } from './newYearBogo';

// Reserved checkout price rules (not redeemable private coupon codes).
const OFFERS = Object.freeze({
  'ANESE-CHECKOUT-OFFER-15': Object.freeze({ code: 'ANESE-CHECKOUT-OFFER-15', type: 'percent', value: 15 }),
  'ANESE-CHECKOUT-OFFER-20': Object.freeze({ code: 'ANESE-CHECKOUT-OFFER-20', type: 'percent', value: 20 }),
});

export function findCheckoutFallbackDiscount(code) {
  return Object.hasOwn(OFFERS, code) ? OFFERS[code] : null;
}

export function checkoutFallbackForInput(code) {
  return findCheckoutFallbackDiscount(code.includes('20') ? 'ANESE-CHECKOUT-OFFER-20' : 'ANESE-CHECKOUT-OFFER-15');
}

export function checkoutDiscountLabel(discount) {
  if (isBogoDiscount(discount)) return BOGO_LABEL;
  return findCheckoutFallbackDiscount(discount.code)
    ? `${discount.value}% checkout offer` : discount.code;
}
