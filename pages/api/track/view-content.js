import { verifiedRequestAdsGrant } from '../../../lib/metaAdsGrant';
import { createHash } from 'node:crypto';
import { getProductById } from '../../../lib/products';
import { getRequestUserData, sendCapiEvent } from '../../../lib/metaCapi';
import { isExcludedIp, isOutsideServiceArea } from '../../../lib/ipFilter';
import { ANESE_STOREFRONT_ORIGINS, canPairViewContent, productViewPageMatches } from '../../../lib/metaStorefront';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

async function reserveView(eventId, ip, origin) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return false;
  const keyFor = input => createHash('sha256').update(input).digest('hex');
  const limit = 'meta:view-rate:' + keyFor(origin + ':' + ip) + ':' + Math.floor(Date.now() / 60000);
  const event = 'meta:view-seen:' + keyFor(origin + ':' + eventId);
  const lua = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],120) end; if n>90 then return 0 end; if redis.call('SET',KEYS[2],'1','EX',172800,'NX') then return 1 else return 0 end";
  const response = await fetch(url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type':'application/json' },
    body: JSON.stringify(['EVAL', lua, '2', limit, event]),
  });
  if (!response.ok) throw new Error('ViewContent duplicate guard unavailable');
  return Number((await response.json()).result) === 1;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  const { origin, host, referer } = req.headers;
  const { productId, eventId, sessionId } = req.body || {};
  if (!ANESE_STOREFRONT_ORIGINS.has(origin) || new URL(origin).host !== host ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    return res.status(403).end();
  }
  const adsGrant = await verifiedRequestAdsGrant(req);
  if (!adsGrant ||
      isExcludedIp(req) || isOutsideServiceArea(req)) return res.status(204).end();
  if (typeof productId !== 'string' || !canPairViewContent(productId) ||
      typeof eventId !== 'string' || !/^[\w-]{12,80}$/.test(eventId)) return res.status(204).end();

  const product = getProductById(productId);
  try {
    const page = new URL(referer);
    if (!product || page.origin !== origin || !productViewPageMatches(page.pathname, productId)) return res.status(204).end();
  } catch { return res.status(204).end(); }

  // No first-party contact or address data is received by this endpoint.
  // Keep the existing opaque tab ID in the same format as this site's Pixel;
  // hashing one side only would break continuity. No object spread of req.body.
  const externalId = typeof sessionId === 'string' && /^[a-z0-9-]{8,80}$/i.test(sessionId) ? sessionId : undefined;
  const userData = getRequestUserData(req, { externalId });
  if (!userData.client_user_agent || !(
    userData.client_ip_address || userData.fbp || userData.fbc || userData.external_id
  )) return res.status(204).end();
  try {
    if (!await reserveView(eventId, userData.client_ip_address || externalId || 'unidentified', origin)) {
      return res.status(204).end();
    }
    await sendCapiEvent({
      eventName: 'ViewContent', eventId, actionSource: 'website', adsGrant,
      eventSourceUrl: new URL('/product/' + product.id, origin).href,
      userData,
      customData: { content_ids: [product.id], content_name: product.name, content_type: 'product', value: product.price, currency: 'USD' },
    });
  } catch (err) { console.error('ViewContent tracking unavailable:', err.message); }
  return res.status(204).end();
}
