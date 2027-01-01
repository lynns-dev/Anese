// Server-side consent registry. Never store an email or customer identifier here.
// Checkout obtains a candidate from the originating request without any KV
// dependency; the optional advertising send must verify the active grant.
import { createHash, randomBytes } from 'crypto';
const TTL = 90 * 24 * 60 * 60;
const valid = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
const key = grant => 'meta:ads-grant:' + createHash('sha256').update(grant).digest('hex');
async function command(args) {
  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) return null;
  try {
    const r = await fetch(process.env.KV_REST_API_URL, {
      method:'POST', headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},
      body: JSON.stringify(args), signal: AbortSignal.timeout(1500),
    });
    if (!r.ok) return null;
    const data = await r.json();
    return data.error ? null : data.result;
  } catch { return null; }
}
export async function createAdsGrant() {
  const grant = randomBytes(24).toString('hex');
  return await command(['SET', key(grant), 'granted', 'EX', TTL]) === 'OK' ? grant : null;
}
export async function revokeAdsGrant(grant) {
  if (!valid(grant)) return true;
  return await command(['SET', key(grant), 'revoked', 'EX', TTL]) === 'OK';
}
export async function activeAdsGrant(grant) {
  return valid(grant) && await command(['GET', key(grant)]) === 'granted';
}
export const ADS_GRANT_TTL = TTL;
