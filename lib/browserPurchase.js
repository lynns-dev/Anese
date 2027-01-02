import {safeAdsContents} from './metaStorefront';
import { fbTrack, refreshPixelIdentity } from './fbPixel';
import { rememberIdentity, clearIdentity } from './identity';
import { getSessionId } from './session';
let pendingMatch = null;
export function preparePurchaseMatch(purchase, match) {
  pendingMatch = purchase && match && match.sessionId === getSessionId() ? {id:String(purchase.orderId || purchase.eventId), ...match} : null;
}

// A verified paid order may be observed on Stripe's return page and again
// on the thank-you page. Track it on the first observation, not after another
// redirect. Retain the existing event ID for Meta's browser/server deduplication.
const tracked = new Set();
const STORAGE_KEY = 'anese-browser-purchases-v1';

function recentOrders() {
  try {
    const values = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(values) ? values : [];
  } catch { return []; }
}

export function trackVerifiedPurchase(purchase) {
  if (typeof window === 'undefined' || !purchase || !(purchase.orderId || purchase.eventId) ||
      purchase.amount === null || purchase.amount === undefined || purchase.amount === '' ||
      !Number.isFinite(Number(purchase.amount)) || Number(purchase.amount) < 0) return false;
  if(purchase.advertisingEligible!==true||!safeAdsContents({content_ids:purchase.contentIds,contents:purchase.contents})){clearIdentity();return false;}
  const id = String(purchase.orderId || purchase.eventId);
  if (tracked.has(id) || recentOrders().includes(id)) return true;
  try { if (purchase.eventId && window.sessionStorage.getItem('anese-meta-purchase:' + purchase.eventId)) return true; } catch {}
  // Existing paired purchases must remain on their original storefront.
  if (purchase.eventSourceUrl) {
    try { if (new URL(purchase.eventSourceUrl).origin !== window.location.origin) return false; }
    catch { return false; }
  }
  try {
    if (pendingMatch?.id === id) {
      const match = pendingMatch; pendingMatch = null;
      rememberIdentity({email:match.email});
      refreshPixelIdentity(undefined,{email:match.email,sessionId:match.sessionId});
    }
    const queued = fbTrack('Purchase', {
      content_ids: purchase.contentIds,
      content_type: 'product',
      contents: purchase.contents,
      num_items: purchase.contents?.reduce((sum, i) => sum + i.quantity, 0),
      ...(purchase.orderId ? { order_id: String(purchase.orderId) } : {}),
      value: Number(purchase.amount),
      currency: 'USD',
    }, purchase.eventId || `order_${id}`);
    if (!queued) return false;
    tracked.add(id);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...recentOrders(), id].slice(-100))); }
    catch { /* The in-memory guard still protects the current document. */ }
    clearIdentity();
    return true;
  } catch { return false; }
}
