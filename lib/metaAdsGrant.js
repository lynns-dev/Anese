// Server-side consent registry. Never store an email or customer identifier here.
// Checkout obtains a candidate from the originating request without any KV
// dependency; the optional advertising send must verify the active grant.
import { createHash, randomBytes } from 'crypto';
import {requestAdsGrant,ANESE_STOREFRONT_ORIGINS} from './metaStorefront';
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
const US_STATES=new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
function reviewedStates(){
  if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='production')return new Set();
  return new Set(String(process.env.META_ADS_US_OPT_OUT_REGIONS||'').split(',').map(s=>s.trim().toUpperCase()).filter(s=>s==='ALL_US'||US_STATES.has(s)));
}
export function regionalAdsPermission(req){
  const country=req?.headers?.['x-vercel-ip-country'],region=req?.headers?.['x-vercel-ip-country-region'];
  if(country!=='US')return null;const reviewed=reviewedStates();
  if(reviewed.has('ALL_US'))return 'ALL_US';
  return typeof region==='string'&&US_STATES.has(region)&&reviewed.has(region)?region:null;
}
export async function createAdsGrant(mode='explicit',region=null) {
  const grant = randomBytes(24).toString('hex');
  const record=mode==='explicit'?'granted':mode==='regional'&&reviewedStates().has(region)?'regional:'+region:null;
  return record&&await command(['SET',key(grant),record,'EX',TTL])==='OK'?grant:null;
}
export async function revokeAdsGrant(grant) {
  if (!valid(grant)) return true;
  return await command(['SET', key(grant), 'revoked', 'EX', TTL]) === 'OK';
}
export async function adsGrantMode(grant){
  if(!valid(grant))return null;const record=await command(['GET',key(grant)]);
  if(record==='granted')return 'explicit';
  if(typeof record==='string'&&record.startsWith('regional:')&&reviewedStates().has(record.slice(9)))return record;
  return null;
}
export async function activeAdsGrant(grant){return Boolean(await adsGrantMode(grant));}
export async function verifiedRequestAdsGrant(req){
  if(process.env.VERCEL_ENV!=='production'||!ANESE_STOREFRONT_ORIGINS.has('https://'+req?.headers?.host))return null;
  const grant=requestAdsGrant(req),mode=await adsGrantMode(grant);
  return mode==='explicit'||(mode&&mode==='regional:'+regionalAdsPermission(req))?grant:null;
}
export const ADS_GRANT_TTL = TTL;
