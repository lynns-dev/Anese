// Standard shipping is free over $50 of merchandise, before checkout discount codes.
export const FREE_SHIPPING_THRESHOLD = 50.01;
export const STANDARD_SHIPPING = 3;
export const FOUNDER_DELIVERY = 'founder-delivery';
export const FOUNDER_DELIVERY_COST = 1000;
export const FOUNDER_DELIVERY_LABEL = 'In-Person Delivery by the Founder';

export function shippingFor(subtotal) {
  const subtotalCents = Math.round(Number(subtotal) * 100);
  return subtotalCents >= Math.round(FREE_SHIPPING_THRESHOLD * 100) ? 0 : STANDARD_SHIPPING;
}
