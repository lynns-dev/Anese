import { fbTrack, generateEventId } from './fbPixel';
import { getSessionId } from './session';
import { ANESE_STOREFRONT_ORIGINS, canPairViewContent, productViewPageMatches, viewAdsDeclined } from './metaStorefront';

export function trackProductView(product) {
  if (typeof window === 'undefined' || !product || viewAdsDeclined(document.cookie, navigator.globalPrivacyControl, navigator.doNotTrack)) return;
  const props = { content_ids: [product.id], content_name: product.name, content_type: 'product', value: product.price, currency: 'USD' };
  const eligible = canPairViewContent(product.id) && ANESE_STOREFRONT_ORIGINS.has(window.location.origin) &&
    productViewPageMatches(window.location.pathname, product.id) &&
    !/(?:^|;\s*)anese_geo=outside(?:;|$)/.test(document.cookie);
  if (!eligible) {
    // Preserve the previous browser event for existing page types; don't
    // expand matching or delivery to a new server event on those pages.
    fbTrack('ViewContent', props);
    return;
  }
  const eventId = generateEventId();
  fbTrack('ViewContent', props, eventId);
  fetch('/api/track/view-content', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ productId: product.id, eventId, sessionId: getSessionId() }),
  }).catch(() => {});
}
