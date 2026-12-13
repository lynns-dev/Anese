// Shared browser/server rules for Anese Meta storefront events.
export const ANESE_STOREFRONT_ORIGINS = new Set(['https://www.anese.co', 'https://aneseskin.com']);

// Only ordinary product pages, not skin-concern landing pages or products
// whose page/offer explicitly markets to a health concern.
const PRODUCT_VIEW_ALLOWLIST = new Set(['hold-my-drink', 'cream-dream-set', 'down-with-the-thickness', 'silk-bag']);
export const canPairViewContent = id => PRODUCT_VIEW_ALLOWLIST.has(id);

export function stripeMetaPurchase(pending, paymentId) {
  if (!ANESE_STOREFRONT_ORIGINS.has(pending.metaSuccessOrigin)) {
    // Existing sessions retain the ID/URL already issued before cutover.
    return { eventId: pending.eventId || undefined, url: pending.url || undefined };
  }
  return {
    eventId: 'anese_purchase_' + paymentId,
    url: new URL('/success', pending.metaSuccessOrigin).href,
    pairedVersion: 2,
  };
}

export function productViewPageMatches(path, productId) {
  return path === '/product/' + productId || path === '/product/' + productId + '/';
}

export function viewAdsDeclined(cookie, gpc, dnt) {
  return gpc === true || gpc === '1' || dnt === '1' ||
    /(?:^|;\s*)anese_ads_consent=(?:denied|declined)(?:;|$)/.test(cookie || '');
}
