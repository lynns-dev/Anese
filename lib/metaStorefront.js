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
  return gpc === true || gpc === '1' || dnt === '1' || /(?:^|;\s*)anese_ads_block=1(?:;|$)/.test(cookie || '') ||
    /(?:^|;\s*)anese_ads_consent=(?:denied|declined)(?:;|$)/.test(cookie || '');
}

// A grant is created only after an affirmative preference choice. Legacy
// cookies, absent values and conflicting values are not consent.
export function adsGrant(cookie, gpc, dnt) {
  if (viewAdsDeclined(cookie, gpc, dnt)) return null;
  const values = String(cookie || '').split(';').map(x => x.trim()).filter(x => x.startsWith('anese_ads_consent='));
  const match = values.length === 1 && values[0].match(/^anese_ads_consent=granted\.([a-f0-9]{48})$/);
  return match ? match[1] : null;
}
export function requestAdsGrant(req) {
  return adsGrant(req?.headers?.cookie, req?.headers?.['sec-gpc'], req?.headers?.dnt);
}
export function browserAdsGrant() {
  return typeof document === 'undefined' || typeof navigator === 'undefined' ? null
    : adsGrant(document.cookie, navigator.globalPrivacyControl, navigator.doNotTrack);
}
export function safeMetaUrl(value) {
  try {
    const url = new URL(value);
    if (!ANESE_STOREFRONT_ORIGINS.has(url.origin)) return null;
    const path = url.pathname;
    if (['/stripe-return', '/amazon-pay/return', '/afterpay/return'].includes(path)) return url.origin + '/success';
    if (/^\/(?:admin|birthday)(?:\/|$)/.test(path)) return null;
    return url.origin + path;
  } catch { return null; }
}
