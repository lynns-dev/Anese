import { browserAdsGrant } from './metaStorefront';
import { automaticBogo, BOGO_BLOCKED, BOGO_CODE } from './newYearBogo';
import { setPaymentDiscount } from './paymentFetch';
import { refreshCartPrices } from './refreshCartPrices';
import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { fbTrack, generateEventId } from './fbPixel';
import { getSessionId } from './session';
import { getIdentity } from './identity';
import { findCheckoutFallbackDiscount } from './checkoutFallbackDiscount';
import { BOOTY_DUO_AD_OFFER, FREE_GIFT, FREE_GIFT_THRESHOLD } from './products';
import { trackCart } from './cartTracking';
import { reportCartActivity } from './emailPlatform';

const CartContext = createContext(null);
const STORAGE_KEY = 'anese-cart';
const LEGACY_DISCOUNT_STORAGE_KEY = 'anese-discount';
const DISCONTINUED_IDS = ['that-booty-tho-6oz'];

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);
  const [open, setOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  // Applied discount code lives here (not in the cart drawer or checkout
  // page individually) so applying it in one place carries through to the
  // other — previously the cart drawer's "Apply" button had no handler at
  // all and the checkout page tracked its own separate, disconnected copy.
  // Keep the coupon in memory; saved bags must never restore an old promo.
  const [storedDiscount, setAppliedDiscount] = useState(null);
  const [promoNow, setPromoNow] = useState(0);
  useEffect(() => {
    const refresh = () => setPromoNow(Date.now());
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, []);
  const automatic = automaticBogo(cart, promoNow);
  const appliedDiscount = automatic || (findCheckoutFallbackDiscount(storedDiscount?.code)
    && cart.some(item => item.id === BOOTY_DUO_AD_OFFER.id) ? null : storedDiscount);
  setPaymentDiscount(appliedDiscount);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      // Drop lines for discontinued products so an old saved cart can't
      // check out something we no longer sell.
      if (saved) setCart(refreshCartPrices(JSON.parse(saved)).filter((i) => !DISCONTINUED_IDS.includes(i.id)));
      window.localStorage.removeItem(LEGACY_DISCOUNT_STORAGE_KEY);
    } catch (e) {
      // ignore malformed/inaccessible storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      // ignore storage write failures (e.g. private browsing quota)
    }
  }, [cart, hydrated]);

  // Auto-add/remove the free gift as the paying subtotal crosses
  // FREE_GIFT_THRESHOLD — no button, no timer, just there once earned (and
  // taken back out if items are removed and the cart drops back below the
  // threshold, so it can't be kept after the qualifying order shrinks).
  // Silent (no drawer-open, no AddToCart pixel/analytics event) since this
  // isn't a shopper action — it's the cart correcting itself.
  useEffect(() => {
    if (!hydrated) return;
    setCart((prev) => {
      const paidTotal = prev.reduce((s, i) => (i.id === FREE_GIFT.id ? s : s + i.price * i.quantity), 0);
      const hasGift = prev.some((i) => i.id === FREE_GIFT.id);
      const qualifies = paidTotal >= FREE_GIFT_THRESHOLD;
      if (qualifies && !hasGift) {
        return [...prev, { ...FREE_GIFT, price: 0, originalPrice: FREE_GIFT.price, quantity: 1 }];
      }
      if (!qualifies && hasGift) {
        return prev.filter((i) => i.id !== FREE_GIFT.id);
      }
      return prev;
    });
  }, [cart, hydrated]);

  // Tells the email system what's in the cart when this device knows who
  // the shopper is (lib/identity.js), so the add_to_cart automation can
  // follow up if they never check out. Debounced, only on real changes —
  // not the cart being restored from localStorage on page load — and the
  // free gift is left out.
  const reportedCartRef = React.useRef(null);
  useEffect(() => {
    if (!hydrated) return undefined;
    const paid = cart.filter((i) => i.id !== FREE_GIFT.id && Number(i.price) > 0);
    const signature = JSON.stringify(paid.map((i) => [i.id, i.quantity]));
    if (reportedCartRef.current === null) {
      reportedCartRef.current = signature;
      return undefined;
    }
    if (signature === reportedCartRef.current) return undefined;
    const timer = setTimeout(() => {
      reportedCartRef.current = signature;
      const { email } = getIdentity();
      if (email) reportCartActivity({ email, items: paid });
    }, 1500);
    return () => clearTimeout(timer);
  }, [cart, hydrated]);

  const add = useCallback((product, quantity = 1) => {
    setCart((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) return prev.map((i) => (i.id === product.id ? { ...i, quantity: i.quantity + quantity } : i));
      return [...prev, { ...product, quantity }];
    });
    setOpen(true);

    if (Number(product.price) > 0) trackCart('added', { name: product.name });
    const eventId = generateEventId();
    const contentId = product.catalogId || product.id;
    fbTrack('AddToCart', {
      content_ids: [contentId],
      content_name: product.name,
      content_type: 'product',
      value: product.price * quantity,
      currency: 'USD',
    }, eventId);
    fetch('/api/track/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'addtocart',
        productName: product.name,
        eventId,
        contentId,
        value: product.price * quantity,
        url: window.location.href,
        sessionId: getSessionId(),
        ...(browserAdsGrant() ? getIdentity() : {}),
      }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const remove = useCallback((id) => setCart((prev) => prev.filter((i) => i.id !== id)), []);

  const setQty = useCallback((id, quantity) => {
    setCart((prev) =>
      quantity <= 0 ? prev.filter((i) => i.id !== id) : prev.map((i) => (i.id === id ? { ...i, quantity } : i))
    );
  }, []);

  // A cleared cart (post-purchase) shouldn't leave a stale applied code
  // sitting around for the next shopping session.
  const clear = useCallback(() => {
    setCart([]);
    setAppliedDiscount(null);
  }, []);

  const applyDiscount = useCallback(async (code, { preserveOnFailure = false, shouldApply, checkoutFallback = false, signal } = {}) => {
    const trimmed = (code || '').trim();
    if (!trimmed) return { valid: false };
    if (automaticBogo(cart) || trimmed.toUpperCase() === BOGO_CODE) return { valid: false, blocked: true, message: BOGO_BLOCKED };
    try {
      const res = await fetch('/api/validate-discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmed, checkoutFallback, cart: cart.map(i => ({ id: i.id, quantity: i.quantity })) }),
        signal,
      });
      const data = await res.json();
      if (data.valid) {
        const discount = { code: data.code, type: data.type, value: data.value };
        if (shouldApply && !shouldApply(discount)) return { ...data, applied: false };
        setAppliedDiscount(discount);
      } else if (!preserveOnFailure) setAppliedDiscount(null);
      return data;
    } catch {
      if (!preserveOnFailure) setAppliedDiscount(null);
      return { valid: false, error: true };
    }
  }, [cart]);

  const clearDiscount = useCallback(() => setAppliedDiscount(null), []);

  const count = cart.reduce((s, i) => s + i.quantity, 0);
  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const codeDiscountAmount = !appliedDiscount
    ? 0
    : appliedDiscount.type === 'percent'
    ? Math.round(total * (appliedDiscount.value / 100) * 100) / 100
    : Math.min(appliedDiscount.value, total);
  const discountedTotal = Math.max(total - codeDiscountAmount, 0);

  const value = {
    cart, open, setOpen, add, remove, setQty, clear, count, total, hydrated,
    appliedDiscount, applyDiscount, clearDiscount, codeDiscountAmount, discountedTotal,
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
