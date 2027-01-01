import { ANESE_STOREFRONT_ORIGINS, adsGrant, viewAdsDeclined } from '../../../lib/metaStorefront';
import { createAdsGrant, revokeAdsGrant, ADS_GRANT_TTL } from '../../../lib/metaAdsGrant';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const { origin, host, cookie } = req.headers;
  if (!ANESE_STOREFRONT_ORIGINS.has(origin) || new URL(origin).host !== host ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return res.status(403).end();
  // Revocation still identifies the previous grant when the GPC header is set.
  const oldGrant = typeof cookie === 'string' ? cookie.match(/(?:^|;\s*)anese_ads_consent=granted\.([a-f0-9]{48})(?:;|$)/)?.[1] : null;
  const allowed = req.body?.allow === true && !viewAdsDeclined('', req.headers['sec-gpc'], req.headers.dnt);
  const set = (value, blocked = false) => res.setHeader('Set-Cookie', ['anese_ads_consent='+value+'; Path=/; Max-Age='+ADS_GRANT_TTL+'; Secure; SameSite=Lax', 'anese_ads_block='+(blocked?'1; Max-Age='+ADS_GRANT_TTL:'0; Max-Age=0')+'; Path=/; Secure; SameSite=Lax']);
  if (!allowed) {
    const revoked = await revokeAdsGrant(oldGrant);
    // Preserve only the old grant key when registry unavailable so another
    // request can revoke it; local block overrides all future browser sends.
    set(revoked ? 'denied' : oldGrant ? 'granted.'+oldGrant : 'denied', true);
    return res.status(revoked ? 200 : 503).json({ allowed:false });
  }
  if (oldGrant && !await revokeAdsGrant(oldGrant)) return res.status(503).json({ allowed:false });
  const grant = await createAdsGrant();
  if (!grant) { set('denied'); return res.status(503).json({ allowed:false }); }
  set('granted.'+grant);
  return res.status(200).json({ allowed:true });
}
