import { verifiedRequestAdsGrant } from '../../../lib/metaAdsGrant';
import { safeMetaUrl } from '../../../lib/metaStorefront';
// Public, fire-and-forget funnel event tracking. Never throws in a way that
// would surface to the visitor — a lost analytics ping shouldn't affect
// their experience.

import { incrementEvent, logEvent, logVisitor, logCatalogProbe } from '../../../lib/analyticsStore';
import { recordJourneyStep, pageLabel, EVENT_LABELS, visitorIdFrom } from '../../../lib/journeys';
import { sendCapiEvent, getRequestUserData } from '../../../lib/metaCapi';
import { isExcludedIp, isOutsideServiceArea } from '../../../lib/ipFilter';
import { fbcSetCookieHeader } from '../../../lib/metaClickId';

import { isCatalogProbePath } from '../../../lib/trafficFilter';

const ALLOWED = ['pageview', 'addtocart', 'checkout_start', 'checkout_payment', 'checkout_review'];
// Logged to the timestamped recent-events feed for the live-activity view.
// pageview is excluded — too high-volume to be useful there.
const LOGGED = ['addtocart', 'checkout_start'];

// Trims a client-supplied string to a sane length so a malformed/hostile
// payload can't bloat the stored visitor entry — same guard
// pages/api/track/heartbeat.js uses on its own fields.
function clip(value, maxLength) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

// Only well-formed, bounded URL parameters are stored — public endpoint.
function cleanParams(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  for (const [key, val] of Object.entries(raw).slice(0, 30)) {
    const k = clip(String(key), 60);
    const v = clip(String(val ?? ''), 300);
    if(k&&v&&/^(utm_(source|medium|campaign|term|content|id)|adset_id|ad_id|placement|campaign_name|adset_name|ad_name)$/.test(k)&&!/[@\x00-\x1f]|https?:\/\/|(?:session_id|client_secret|access_token)=/i.test(v))out[k]=v;
  }
  return Object.keys(out).length ? out : undefined;
}

// Maps our internal event names to Meta's standard event names for CAPI,
// paired with the browser Pixel call sharing the same eventId (see
// lib/useCart.js, pages/checkout.jsx) so Meta dedupes instead of
// double-counting.
const CAPI_EVENT_NAMES = { addtocart: 'AddToCart', checkout_start: 'InitiateCheckout' };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const { event, productName, eventId, contentId, contentIds, contents, value, url, sessionId, email, phone, source, campaign, path, visitSource, fbc, params, referrer, device } = req.body || {};

  // Keep catalog probes out of shopper metrics and CAPI, but preserve a
  // separate capped diagnostic trail. Only the current path is filtered;
  // a later genuine product/checkout visit from this browser is unaffected.
  if (isCatalogProbePath(path || url)) {
    if (event === 'pageview') {
      try { await logCatalogProbe(); } catch (err) { console.error('Probe diagnostic failed:', err); }
    }
    return res.status(204).end();
  }

  // Re-issue the Meta click ID cookie from the server. The browser sends its
  // click ID on the first page view of a visit (pages/_app.jsx); setting the
  // same value back in a response header is what lets it outlive Safari's
  // 24-hour/7-day cap on cookies written by JavaScript, so it is still there
  // when the shopper comes back to buy — see lib/metaClickId.js.
  const adsGrant = await verifiedRequestAdsGrant(req);
  if (fbc && adsGrant) {
    const cookie = fbcSetCookieHeader(fbc, {
      hostname: req.headers.host,
      secure: String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() !== 'http',
    });
    if (cookie) res.setHeader('Set-Cookie', cookie);
  }
  if (ALLOWED.includes(event) && !isExcludedIp(req)) {
    // Outside the US (lib/ipFilter.js): still listed in admin's Visitors tab,
    // flagged, so unusual traffic stays visible — but kept out of the funnel
    // counters, the activity feed, and Meta's server-side events.
    const outside = isOutsideServiceArea(req);
    // The Meta send and the KV analytics writes are started together and
    // kept in separate try/catch blocks on purpose. They used to sit in one
    // sequential try: the KV counter went first, so a transient KV failure
    // (quota, rate limit, a blip at the provider) threw before the Meta call
    // was ever reached and the conversion was lost silently — an internal
    // dashboard number taking down an ad-optimization signal. Running them
    // concurrently also means Meta isn't waiting behind two KV round-trips.
    const capiEventName = CAPI_EVENT_NAMES[event];
    const capiSend = capiEventName && eventId && !outside && adsGrant && safeMetaUrl(url)
      ? sendCapiEvent({
          eventName: capiEventName,
          eventId,
          eventSourceUrl: safeMetaUrl(url),
          adsGrant,
          // email/phone ride along whenever the shopper has already given
          // them (lib/identity.js remembers them across the visit), so an
          // AddToCart or InitiateCheckout later in a session carries the
          // same identifiers Purchase does instead of matching on cookies
          // alone. They're hashed in getRequestUserData before sending.
          userData: getRequestUserData(req, {
            email,
            phone,
            externalId: sessionId || undefined,
          }),
          customData: {
            currency: 'USD',
            value,
            content_ids: contentIds || (contentId ? [contentId] : undefined),
            content_type: 'product',
            contents,
          },
        }).catch((err) => console.error('Meta CAPI send failed:', err))
      : null;

    // Counted once per person, not per browser tab: the long-lived visitor
    // cookie (lib/visitTracking.js) is the same across tabs and return
    // visits, while sessionId is new in every tab — which made one shopper
    // with two tabs, or coming back later the same day, count twice.
    const visitorId = visitorIdFrom(req);
    const dedupeId = visitorId || sessionId;
    try {
      if (!outside) await incrementEvent(event, dedupeId);
      // Admin's Paths tab (lib/journeys.js): one step per page or funnel event.
      if (!outside) {
        await recordJourneyStep(req, {
          sessionId,
          label: event === 'pageview' ? pageLabel(path) : EVENT_LABELS[event],
          source: event === 'pageview' ? clip(visitSource, 60) : null,
        });
      }
      if (!outside && LOGGED.includes(event)) {
        await logEvent(event, {
          ...(productName ? { productName } : {}),
          ...(sessionId ? { sessionId } : {}),
          ...(visitorId ? { visitorId } : {}),
        });
      }
      // One entry per visitor per day (see logVisitor's own dedup) into the
      // admin "past traffic" list — pageview is the highest-fidelity signal
      // for "this is a real visit," same reasoning DEDUPED_EVENTS in
      // lib/analyticsStore.js already gives it for the funnel counters.
      if (event === 'pageview' && sessionId) {
        await logVisitor({
          sessionId,
          dedupeId,
          source: clip(source, 80) || 'Direct',
          campaign: clip(campaign, 80),
          path: clip(path, 200),
          // The landing page's URL parameters (utm_*, fbclid, ad names…)
          // and referring site, for admin → Visitors.
          params: cleanParams(params),
          referrer:(()=>{try{return new URL(referrer).origin;}catch{return null;}})(),
          device: clip(device, 20),

          ...(outside ? { outsideServiceArea: true } : {}),
        });
      }
    } catch (err) {
      console.error('Event tracking failed:', err);
    }

    // Awaited before responding: on serverless the function can be frozen
    // the moment the response is sent, which would abandon an in-flight
    // request to Meta.
    await capiSend;
  }

  return res.status(204).end();
}
