import {safeMetaUrl,safeAdsContents} from './metaStorefront';
// Every paid order is reported to Meta as a server-side Purchase, and the
// outcome is kept on the order itself (order.meta) so nothing is lost
// silently: lib/orderFulfillment.js sends it at checkout, and
// pages/api/meta/resend-purchases.js (hourly cron) retries any order Meta
// didn't accept.
//
// Deduplication: the event_id is the same one the browser Pixel's Purchase
// on /success used, so Meta counts a pixel+server pair once; an order with
// no browser event id gets a stable `order_<id>` instead. A retry only ever
// resends an order whose earlier send was never accepted, and always with
// the same event_id, so it can't add a second Purchase for the same order.
//
// Only purchase records that captured an explicit advertising permission
// at checkout are eligible for forwarding. Legacy records remain available
// to the store for fulfillment; they cannot acquire consent retroactively.

import { sendCapiEvent, buildUserData } from './metaCapi';
import {parseFbc,buildFbc,isLiveClick,isFbclid} from './metaClickId';

// Meta rejects website events whose event_time is more than 7 days old; a
// small margin keeps a retry from racing that cutoff.
export const RESEND_WINDOW_MS = 7 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000;
export const MAX_ATTEMPTS = 24;

// What's stored on the order for a later resend: the event id plus the
// shopper's own match data (IP, user agent, _fbp/_fbc) captured from the
// checkout request, since a retry's own request is the cron's, not theirs.
export function initialMetaRecord({ orderId, eventId, url, browser, sessionId, eventTime, adsGrant }) {
  return {
    eventId: eventId || `order_${orderId}`,
    datasetId: String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim() || null,
    url: adsGrant ? safeMetaUrl(url) : null,
    browser: adsGrant ? browser || null : null,
    sessionId: adsGrant ? sessionId || null : null,
    adsGrant: adsGrant || null,
    ...(Number.isSafeInteger(eventTime) && eventTime > 0 ? { eventTime } : {}),
    sent: false,
    attempts: 0,
  };
}

// For an order saved before order.meta existed (see the header comment).
export function backfillMetaRecord(order) {
  return {
    eventId: `order_${order.id}`,
    actionSource: 'other',
    url: null,
    browser: null,
    sessionId: null,
    sent: false,
    attempts: 0,
    backfilled: true,
  };
}

// The click ID for an order whose request didn't carry the _fbc cookie,
// taken from what the browser recorded with the order (lib/attribution.js):
// the stored click ID itself where there is one, otherwise Meta's fbc format
// rebuilt from the fbclid on the order's ad touch. The timestamp is when the
// click was seen, which is what Meta asks for — falling back to the order
// time only for orders saved before that was recorded.
export function fbcFromAttribution(order) {
  const attr = order.attribution;
  if (!attr) return null;
  const stored = parseFbc(attr.fbc);
  if(stored&&isLiveClick(stored.at))return /^fb\.\d+\.\d{13}\./.test(attr.fbc)?attr.fbc:buildFbc(stored.fbclid,stored.at);
  if(!isFbclid(attr.fbclid))return null;
  const orderTime = new Date(order.createdAt || Date.now()).getTime();
  const seenAt = Date.parse(attr.capturedAt);
  return Number.isFinite(seenAt)&&seenAt<=orderTime&&isLiveClick(seenAt)?buildFbc(attr.fbclid,seenAt):null;
}

// Sends the Purchase for an order and resolves to its updated meta record.
// Never throws.
export async function sendOrderPurchase(order, meta) {
  if(order.status!=='paid'||order.knownMinor===true||order.isMinor===true||order.customer?.isMinor===true||!meta.adsGrant||!Array.isArray(order.items)||!order.items.length||!safeAdsContents({content_ids:order.items.map(i=>i.id)}))return { ...meta, privacySkipped:true, lastError:'No recorded advertising permission; not forwarded.' };
  // Historical retries belong to the previous pixel, not the new dataset.
  if (String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim() === '1947838263296973' && meta.datasetId !== '1947838263296973') {
    return { ...meta, lastError: 'Purchase belongs to the previous dataset; not forwarded.' };
  }
  const items=order.items;
  const actionSource=meta.actionSource||'website';const eventTime=meta.eventTime||Math.floor(Date.parse(order.createdAt)/1000);
  if(!Number.isSafeInteger(eventTime)||eventTime<=0||eventTime>Math.floor(Date.now()/1000)+300||Date.now()-eventTime*1000>7*86400000||!Number.isFinite(Number(order.amount))||order.amount==null||Number(order.amount)<0||!meta.eventId||items.some(i=>!Number.isSafeInteger(Number(i.quantity))||Number(i.quantity)<1||i.price==null||!Number.isFinite(Number(i.price))||Number(i.price)<0))return {...meta,privacySkipped:true,lastError:'Incomplete verified purchase data; not forwarded.'};
  const browser = { ...(meta.browser || {}) };
  if(!parseFbc(browser.fbc)||!isLiveClick(parseFbc(browser.fbc).at))browser.fbc=fbcFromAttribution(order);
  const result = await sendCapiEvent({
    eventName: 'Purchase',
    adsGrant: meta.adsGrant,
    eventId: meta.eventId,
    actionSource,
    eventSourceUrl: actionSource === 'website' ? (meta.url || undefined) : undefined,
    eventTime,
    userData: buildUserData(browser, {
      email: order.email,
      phone:order.shipping?.phone,shipping:order.shipping,
      externalId: meta.sessionId || undefined,
    }),
    customData: {
      currency: 'USD',
      value:Number(order.amount),
      // order_id, content_type, and num_items were the gap Meta's own
      // Purchase-event diagnostic flagged (a low match/parameter-
      // completeness score) — order_id in particular also lets Meta dedupe
      // against Shop/catalog-sourced orders of the same purchase, not just
      // against this event's own pixel/CAPI pair.
      order_id: order.id,
      content_type: 'product',
      content_ids: items.map((i) => i.id),
      contents: items.map((i) => ({ id: i.id, quantity:Number(i.quantity),item_price:Number(i.price) })),
      num_items: items.reduce((sum, i) => sum+Number(i.quantity), 0),
    },
  });
  return {
    ...meta,
    sent: result.ok,
    ...(result.privacySkipped ? {privacySkipped:true} : {}),
    attempts: (meta.attempts || 0) + (result.disabled ? 0 : 1),
    ...(result.ok ? { sentAt: new Date().toISOString(), lastError: null } : { lastError: result.error || 'unknown error' }),
  };
}
