// Shared standard shipping rate and free-shipping threshold.
export const FREE_SHIPPING_THRESHOLD = 50;
export const STANDARD_SHIPPING = 3;
export const FOUNDER_DELIVERY = 'founder-delivery';
export const FOUNDER_DELIVERY_COST = 1000;
export const FOUNDER_DELIVERY_LABEL = 'In-Person Delivery by the Founder';

export function shippingFor(subtotal) {
  return Number(subtotal) >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING;
}
