import { isPuertoRicoAddress, puertoRicoShippingAddressError } from './puertoRicoShipping';
import { quoteShopPayCart } from './shopPayQuote';
import { FOUNDER_DELIVERY, FOUNDER_DELIVERY_COST } from './shipping';

export async function validateCheckout(body = {}, { allowFounderDelivery = false } = {}) {
  const addressError = puertoRicoShippingAddressError(body.shipping);
  if (addressError) throw new Error(addressError);
  const method = body.shipping?.method;
  const founderDelivery = allowFounderDelivery && !isPuertoRicoAddress(body.shipping) && method === FOUNDER_DELIVERY;
  if (method != null && !founderDelivery) throw new Error('Invalid shipping method.');
  const quote = await quoteShopPayCart(body.items || body.cart, body.discountCode, body.freeShipping === true);
  const protection = Number(body.shippingProtection || 0);
  if (![0, 2.79].includes(protection)) throw new Error('Invalid shipping protection.');
  const shipping = founderDelivery ? FOUNDER_DELIVERY_COST : quote.shipping;
  const expected = Math.round((quote.total - quote.shipping + shipping + protection) * 100);
  if (!Number.isFinite(Number(body.amount)) || Math.round(Number(body.amount) * 100) !== expected) {
    throw new Error('Your order total changed. Refresh checkout and reapply your discount before paying.');
  }
  return { ...quote, shipping, total: expected / 100 };
}
