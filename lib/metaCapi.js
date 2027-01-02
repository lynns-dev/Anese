import { activeAdsGrant } from './metaAdsGrant';
import {safeMetaUrl,safeAdsContents} from './metaStorefront';
// Meta Conversions API — server-side event sends, paired with the browser
// Pixel (lib/fbPixel.js) via a shared event_id so Meta dedupes a pixel+CAPI
// pair instead of double-counting. Wired into pages/api/track/event.js
// (AddToCart, InitiateCheckout) and lib/orderFulfillment.js (Purchase).

import crypto from 'crypto';
import {isIP} from 'node:net';
import {parseFbc,isLiveClick} from './metaClickId';

// Meta retires Marketing API versions on a schedule (v19.0, which this used
// to call, was retired Feb 2025; everything before v24.0 on June 9, 2026),
// and a call to a retired version can be rejected outright — silently
// losing every server-side event. Overridable with META_GRAPH_API_VERSION
// so the next bump doesn't need a code change; check
// developers.facebook.com/docs/graph-api/changelog/versions.
export const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || 'v25.0';

// Last accepted / last failed send, kept in KV so admin's dashboard can
// show whether Meta is actually receiving server events (Events Manager's
// "data freshness" goes blank when it isn't). Best-effort: a KV hiccup
// never affects the event send itself.
function rawMetaAccessToken() {
  // Never reuse the old dataset credential during this pixel migration.
  return String(String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim() === '1947838263296973'
    ? process.env.META_CAPI_ACCESS_TOKEN_1947838263296973 || '' : process.env.META_CAPI_ACCESS_TOKEN || '');
}

const STATUS_KEY = { ok: 'meta_capi:last_ok', error: 'meta_capi:last_error' };

async function recordStatus(kind, payload) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return;
  try {
    await fetch(`${url}/set/${STATUS_KEY[kind]}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...payload, at: new Date().toISOString(), graphVersion: GRAPH_VERSION }),
    });
  } catch {
    // best-effort — see above
  }
}

export async function getCapiStatus() {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const read = async (key) => {
    if (!url || !token) return null;
    try {
      const res = await fetch(`${url}/get/${key}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      return data.result ? JSON.parse(data.result) : null;
    } catch {
      return null;
    }
  };
  const [lastOk, lastError] = await Promise.all([read(STATUS_KEY.ok), read(STATUS_KEY.error)]);
  return {
    configured: Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID && rawMetaAccessToken()),
    graphVersion: GRAPH_VERSION,
    testMode: Boolean(process.env.META_CAPI_TEST_EVENT_CODE),
    lastOk,
    lastError,
  };
}

// Meta official customer-information normalization. No new collection.
function sha256(value){return crypto.createHash('sha256').update(value,'utf8').digest('hex');}
function hashEmail(email){const clean=typeof email==='string'?email.trim().toLowerCase():'';return clean.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)?sha256(clean):undefined;}
function hashPhone(phone){if(typeof phone!=='string'||!/^[+\d() .-]{7,32}$/.test(phone.trim()))return;const digits=phone.replace(/\D/g,''),formatted=digits.length===10?'1'+digits:digits;return /^1[2-9]\d{2}[2-9]\d{6}$/.test(formatted)&&!/^(.)\1+$/.test(formatted.slice(1))?sha256(formatted):undefined;}
const STATES=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MO MS MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' '));
const normalized=value=>typeof value==='string'?value.trim().normalize('NFC').toLowerCase():'';
function letters(value,name=false){const clean=normalized(value);if(!clean||clean.length>100||!/[\p{L}]/u.test(clean)||!/^[\p{L}\p{M} .’'\-]+$/u.test(clean)||/^(unknown|none|not available|test)$/i.test(clean)||(name&&/^(mr|mrs|ms|miss|dr|prof|jr|sr|ii|iii|iv|llc|inc|corp|company)$/i.test(clean.replace(/\./g,''))))return '';return clean.replace(/[\p{P}\s]/gu,'');}
export function normalizePurchaseContact(shipping){
 if(!shipping||typeof shipping!=='object')return {};
 let fn=letters(shipping.firstName,true),ln=letters(shipping.lastName,true);
 if(!shipping.firstName&&!shipping.lastName&&typeof shipping.name==='string'){const parts=shipping.name.trim().split(/\s+/u);if(parts.length===2&&letters(parts[0],true)&&letters(parts[1],true)){fn=letters(parts[0],true);ln=letters(parts[1],true);}}
 const raw=typeof shipping.state==='string'?shipping.state.trim().toUpperCase():'',state=raw==='US-PR'||raw==='PUERTO RICO'?'PR':raw;
 const zip=typeof shipping.zip==='string'?shipping.zip.trim():'',validZip=/^\d{5}(?:-?\d{4})?$/.test(zip)&&zip.slice(0,5)!=='00000';
 const rawCountry=normalized(shipping.country),domestic=STATES.has(state)&&validZip&&((state==='PR')===/^00[679]\d{2}/.test(zip));
 let country=['us','usa','united states','united states of america'].includes(rawCountry)?'us':['pr','puerto rico'].includes(rawCountry)?'pr':'';
 if(!rawCountry&&domestic)country=state==='PR'?'pr':'us';if(country==='pr'&&state&&state!=='PR')country='';
 return {fn:fn||undefined,ln:ln||undefined,ct:country?letters(shipping.city)||undefined:undefined,st:country&&STATES.has(state)?state.toLowerCase():undefined,zp:country&&validZip&&(!STATES.has(state)||domestic)&&(country!=='pr'||/^00[679]\d{2}/.test(zip))?zip.slice(0,5):undefined,country:country||undefined};
}
// Strips the wrappers proxies add — [::1]:443 brackets-and-port, a %eth0
// zone id — and unwraps IPv4-mapped IPv6 (::ffff:1.2.3.4), which is an IPv4
// address wearing a colon and must not be mistaken for a real IPv6 one.
function normalizeIp(raw) {
  let ip = String(raw || '').trim();
  const bracketed = ip.match(/^\[(.+)\](?::\d+)?$/);
  if (bracketed) ip = bracketed[1];
  // A bare "1.2.3.4:5678" — an IPv6 address has more than one colon, so a
  // single one here is always a port.
  else if ((ip.match(/:/g) || []).length === 1 && ip.includes('.')) ip = ip.split(':')[0];
  ip = ip.split('%')[0];
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return mapped ? mapped[1] : ip;
}

function isRoutable(ip){const version=isIP(ip);if(version===6)return !/^(::(?:1)?$|::ffff:|fe[89ab]|f[cd]|ff)/i.test(ip);if(version===4)return !/^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|2(?:2[4-9]|[3-5]\d)\.)/.test(ip);return false;}
function pickClientIp(req){const forwarded=req?.headers?.['x-vercel-forwarded-for']||req?.headers?.['x-forwarded-for'];return [...(typeof forwarded==='string'?forwarded.split(','):[]),req?.headers?.['x-real-ip'],req?.socket?.remoteAddress].filter(v=>typeof v==='string').map(normalizeIp).find(isRoutable)||null;}
function validFbc(value,now=Date.now()){const parsed=parseFbc(value);return parsed&&/^fb\.\d+\.\d{13}\./.test(value)&&isLiveClick(parsed.at,now)?value:undefined;}
function validFbp(value,now=Date.now()){const match=typeof value==='string'&&value.match(/^fb\.\d+\.(\d{13})\.\d{1,32}$/);return match&&isLiveClick(Number(match[1]),now)?value:undefined;}
function validAgent(value){return typeof value==='string'&&value.length<=1024&&value.trim()&&!/[\x00-\x1f\x7f]/.test(value)?value:undefined;}
export function getBrowserContext(req) {
  const cookies = req?.cookies || {};
  return {
    clientIp: req ? pickClientIp(req) : null,
    userAgent:validAgent(req?.headers?.['user-agent'])||null,
    fbp:validFbp(cookies._fbp)||null,
    fbc:validFbc(cookies._fbc)||null,
  };
}

// email/phone/externalId are optional — pass whatever's actually known at
// the call site (e.g. Purchase has them, a bare AddToCart usually doesn't)
// and this only includes the fields it actually got.
export function buildUserData(browser,{email,phone,externalId,shipping}={}){
  const em = hashEmail(email);
  const ph=hashPhone(phone),contact=normalizePurchaseContact(shipping),ip=typeof browser?.clientIp==='string'&&isRoutable(normalizeIp(browser.clientIp))?normalizeIp(browser.clientIp):null,ua=validAgent(browser?.userAgent),fbp=validFbp(browser?.fbp),fbc=validFbc(browser?.fbc);
  return {
    ...(ip?{client_ip_address:ip}:{}),...(ua?{client_user_agent:ua}:{}),...(fbp?{fbp}:{}),...(fbc?{fbc}:{}),
    ...Object.fromEntries(Object.entries(contact).filter(([,v])=>Boolean(v)).map(([k,v])=>[k,sha256(v)])),
    ...(em ? { em } : {}),
    ...(ph ? { ph } : {}),
    ...(typeof externalId === 'string' && /^[a-zA-Z0-9_-]{8,100}$/.test(externalId) ? { external_id: externalId } : {}),
  };
}

export function getRequestUserData(req, identifiers) {
  return buildUserData(getBrowserContext(req), identifiers);
}

// Resolves to { ok, error } and never throws. eventTime (unix seconds)
// defaults to now; a resend passes the original purchase time instead —
// Meta rejects website events older than 7 days. actionSource defaults to
// 'website'; a backfill of orders saved without browser data uses 'other'
// (see lib/metaPurchase.js).
export async function sendCapiEvent({ eventName, eventId, eventSourceUrl, userData, customData, eventTime, actionSource = 'website', adsGrant }) {
  if(process.env.VERCEL_ENV!=='production'||!safeAdsContents(customData))return {ok:false,disabled:true,privacySkipped:true,error:'Non-production or sensitive event excluded.'};
  if (!await activeAdsGrant(adsGrant)) return { ok:false, disabled:true, privacySkipped:true, error:'No active advertising permission.' };
  const safeUrl = safeMetaUrl(eventSourceUrl);
  if(actionSource==='website'&&(!safeUrl||!validAgent(userData?.client_user_agent)))return {ok:false,disabled:true,privacySkipped:true,error:'Required website context unavailable.'};
  const diagnostic = {eventName, source: safeUrl ? new URL(safeUrl).origin : null,
    path: safeUrl ? new URL(safeUrl).pathname : null, emailPresent:Boolean(userData?.em), externalIdPresent:Boolean(userData?.external_id),matchFieldsPresent:Object.fromEntries(['em','ph','fn','ln','zp','st','country','ct','external_id','fbc','fbp','client_ip_address','client_user_agent'].map(k=>[k,Boolean(userData?.[k])]))};
  const pixelId = String(process.env.NEXT_PUBLIC_META_PIXEL_ID || '').trim();
  const accessToken = rawMetaAccessToken().trim();
  if (pixelId === '1947838263296973' && !accessToken) return { ok: false, disabled: true, error: 'New dataset access token is not configured.' };
  if (!pixelId || !accessToken) {
    console.error('NEXT_PUBLIC_META_PIXEL_ID / META_CAPI_ACCESS_TOKEN are not set — skipping CAPI event.');
    await recordStatus('error', { eventName, error: 'NEXT_PUBLIC_META_PIXEL_ID / META_CAPI_ACCESS_TOKEN are not set.' });
    return { ok: false, error: 'NEXT_PUBLIC_META_PIXEL_ID / META_CAPI_ACCESS_TOKEN are not set.' };
  }

  const outgoingData=customData?{...customData,...(Array.isArray(customData.contents)?{contents:customData.contents.map(i=>({id:i.id,...(Number.isFinite(i.quantity)?{quantity:i.quantity}:{}),...(Number.isFinite(i.item_price)?{item_price:i.item_price}:{})}))}:{})}:undefined;
  const body = {
    data: [
      {
        event_name: eventName,
        event_time: eventTime || Math.floor(Date.now() / 1000),
        event_id: eventId,
        action_source: actionSource,
        ...(safeUrl ? { event_source_url: safeUrl } : {}),
        user_data: userData,
        custom_data: outgoingData,
      },
    ],
  };
  const testEventCode = process.env.META_CAPI_TEST_EVENT_CODE;
  if (testEventCode) body.test_event_code = testEventCode;

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events?access_token=${accessToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await res.json().catch(() => null);
    if (!res.ok || !(Number(result?.events_received) > 0)) {
      // Do not persist or log upstream response bodies (they may echo identifiers).
      const message = 'Meta did not acknowledge an event (HTTP '+res.status+').';
      console.error('Meta CAPI event failed:', res.status);
      await recordStatus('error', { ...diagnostic, accepted:false, status:res.status, error:message });
      return { ok: false, error: message };
    }
    await recordStatus('ok', { ...diagnostic, accepted:true });
    return { ok: true };
  } catch (err) {
    console.error('Meta CAPI request failed.');
    await recordStatus('error', { ...diagnostic, accepted:false, error:'Request failed.' });
    return { ok: false, error:'Request failed.' };
  }
}
