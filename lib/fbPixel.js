// Meta Pixel — client-side event firing. Paired with server-side
// Conversions API calls (lib/metaCapi.js) via a shared event_id so Meta
// dedupes a pixel+CAPI pair instead of double-counting the same action.
// Wiring: PageView/init in pages/_app.jsx, ViewContent in
// pages/product/[id].jsx, AddToCart in lib/useCart.js, InitiateCheckout in
// pages/checkout.jsx, Purchase in pages/success.jsx.

import { clearIdentity, getIdentity, normalizeEmail } from './identity';
import { getSessionId } from './session';
import { isCatalogProbePath } from './trafficFilter';
import {browserAdsGrant,safeAdsPage,safeAdsContents,safeAdsQuery} from './metaStorefront';

export function generateEventId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// The Pixel SDK permits one later init if the initial user-data object
// was empty. Keep anonymous browser events paired using eventID; direct CAPI
// carries the tab ID from the start, and identified browser events attach
// the exact same ID when a valid current email becomes available.
let matchedEmail = '';
let matchedSessionId = '';
let revoked = false;
export function revokePixelIdentity() {
  clearIdentity();
  if (!revoked && typeof window !== 'undefined' && typeof window.fbq === 'function') {
    revoked = true;
    try { window.fbq('consent', 'revoke'); } catch {}
  }
}
export function refreshPixelIdentity(pixelId, verified = {}) {
  if (!loadPixel(pixelId)) return false;
  const { email, phone } = getIdentity();
  const known = normalizeEmail(verified.email || email);
  const externalId = verified.sessionId || getSessionId();
  if (matchedEmail && (known !== matchedEmail || (matchedSessionId && externalId !== matchedSessionId))) {
    // Never assign another customer's conversion to the initialized person.
    revokePixelIdentity(); return false;
  }
  if (!known || matchedEmail) return Boolean(matchedEmail);
  window.fbq('init', initializedPixel, { em:known, ...(externalId ? {external_id:externalId} : {}) });
  matchedEmail = known;
  matchedSessionId = externalId || '';
  return true;
}

// Keep initialization independent of React's effect ordering: a landing-page
// ViewContent or payment-success event may run before the app's tracking effect.
let initializedPixel;
function configuredPixel() {
  const configured = String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').replace(/^[\s'"]+|[\s'"]+$/g, '');
  return /^\d+$/.test(configured) ? configured : '';
}

function isStorefront() {
  return typeof window !== 'undefined' && !/^\/(?:admin(?:\/|$)|birthday(?:\/|$))/.test(window.location.pathname) &&
    !isCatalogProbePath(window.location.pathname) &&
    safeAdsPage(window.location.pathname) &&
    Boolean(browserAdsGrant()) && safeAdsQuery(window.location.search) && !window.location.hash &&
    !/^\/(?:stripe-return|amazon-pay\/return|afterpay\/return)(?:\/|$)/.test(window.location.pathname);
}

export function loadPixel(pixelId = configuredPixel()) {
  pixelId = String(pixelId || '').replace(/^[\s'"]+|[\s'"]+$/g, '');
  if (typeof window === 'undefined') return false;
  if (!browserAdsGrant()) { revokePixelIdentity(); return false; }
  if(!isStorefront()){if(window.fbq)revokePixelIdentity();return false;}
  if(revoked||!/^\d+$/.test(pixelId))return false;
  if (typeof window.fbq !== 'function') {
    // Canonical Meta Pixel queue contract. Queue before inserting the script
    // so early events are preserved even while the library loads asynchronously.
    const n = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    window.fbq = n;
    if (!window._fbq) window._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    initializedPixel = undefined;
  }

  if (initializedPixel !== pixelId) {
    window.fbq('set','autoConfig',false,pixelId);
    window.fbq('init',pixelId,{});
    initializedPixel = pixelId;
  }

  if (!document.querySelector('script[src="https://connect.facebook.net/en_US/fbevents.js"]') && !window.fbq.callMethod) {
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }
  return true;
}

export function fbTrack(eventName, params, eventId) {
  if(!safeAdsContents(params)){revokePixelIdentity();return false;}
  if (!loadPixel()) return false;
  if (matchedEmail && getIdentity().email !== matchedEmail) { revokePixelIdentity(); return false; }
  refreshPixelIdentity(undefined);
  if (revoked) return false;
  if (eventId) window.fbq('track', eventName, params || {}, { eventID: eventId });
  else window.fbq('track', eventName, params || {});
  return true;
}
