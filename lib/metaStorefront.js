// Shared browser/server rules for Anese Meta storefront events.
export const ANESE_STOREFRONT_ORIGINS = new Set(['https://www.anese.co', 'https://aneseskin.com']);

// Only ordinary product pages, not skin-concern landing pages or products
// whose page/offer explicitly markets to a health concern.
const PRODUCT_VIEW_ALLOWLIST = new Set(['hold-my-drink', 'cream-dream-set', 'silk-bag']);
export const canPairViewContent = id => PRODUCT_VIEW_ALLOWLIST.has(id);
export function safeAdsPage(path) {
  if (['/', '/shop', '/checkout', '/checkout-qb', '/success'].includes(path)) return true;
  const product = typeof path==='string' && path.match(/^\/product\/([^/]+)\/?$/);
  return Boolean(product && canPairViewContent(product[1]));
}
export function safeAdsQuery(search) {
  return [...new URLSearchParams(search || '').entries()].every(([k,v])=>
    /^(?:utm_(?:source|medium|campaign|term|content|id)|fbclid|adset_id|ad_id|placement|campaign_name|adset_name|ad_name)$/.test(k) &&
    v.length<=300 && !/[@\x00-\x1f]|https?:\/\/|(?:session_id|client_secret|sk_live|pk_live|password|access_token)=/i.test(v));
}
export function safeAdsContents(data={}) {
  if(!data)data={};
  if((data.content_ids!=null&&!Array.isArray(data.content_ids))||(data.contents!=null&&!Array.isArray(data.contents)))return false;
  const ids=[...(data.content_ids||[]),...(data.contents||[]).map(i=>i?.id)];
  return ids.every(id=>PRODUCT_VIEW_ALLOWLIST.has(id)||['gift','cloud-slippers'].includes(id));
}


export function stripeMetaPurchase(pending, paymentId) {
  if (!ANESE_STOREFRONT_ORIGINS.has(pending.metaSuccessOrigin)) {
    // Existing sessions retain the ID/URL already issued before cutover.
    return { eventId: pending.eventId || undefined, url: pending.url || undefined };
  }
  return {
    eventId: 'anese_purchase_' + paymentId,
    url: new URL('/success', pending.metaSuccessOrigin).href,
    pairedVersion: 2,
  };
}

export function productViewPageMatches(path, productId) {
  return path === '/product/' + productId || path === '/product/' + productId + '/';
}

export function viewAdsDeclined(cookie, gpc, dnt) {
  return gpc === true || gpc === '1' || dnt === '1' || dnt==='yes' || /(?:^|;\s*)anese_ads_block=1(?:;|$)/.test(cookie || '') ||
    /(?:^|;\s*)anese_ads_consent=(?:denied|declined)(?:;|$)/.test(cookie || '');
}

// A grant is created only after an affirmative preference choice. Legacy
// cookies, absent values and conflicting values are not consent.
export function adsGrant(cookie, gpc, dnt) {
  if (viewAdsDeclined(cookie, gpc, dnt)) return null;
  const values = String(cookie || '').split(';').map(x => x.trim()).filter(x => x.startsWith('anese_ads_consent='));
  const match = values.length === 1 && values[0].match(/^anese_ads_consent=granted\.([a-f0-9]{48})$/);
  return match ? match[1] : null;
}
export function requestAdsGrant(req) {
  return adsGrant(req?.headers?.cookie, req?.headers?.['sec-gpc'], req?.headers?.dnt);
}
let verifiedBrowserGrant=null, currentMode='off', checking=null, revision=0;
export function browserAdsMode(){return browserAdsGrant()?currentMode:'off';}
export function browserAdsGrant(){
  if(typeof document==='undefined'||typeof navigator==='undefined'||typeof window==='undefined'||!ANESE_STOREFRONT_ORIGINS.has(window.location.origin))return null;
  const grant=adsGrant(document.cookie,navigator.globalPrivacyControl,navigator.doNotTrack);
  return grant&&grant===verifiedBrowserGrant?grant:null;
}
export function clearBrowserAdsGrant(){verifiedBrowserGrant=null;currentMode='off';}
function eraseMetaClickCaches(){
  try{
    window.localStorage.removeItem('anese-meta-click');
    window.sessionStorage.removeItem('anese-fbc-synced');
    for(const name of ['_fbc','_fbp']){
      document.cookie=name+'=; Path=/; Max-Age=0; Secure; SameSite=Lax';
      document.cookie=name+'=; Path=/; Max-Age=0; Secure; SameSite=Lax; Domain='+window.location.hostname.replace(/^www\./,'');
    }
  }catch{}
}
export async function updateAdsPreference(action='status'){
  if(typeof window==='undefined'||!ANESE_STOREFRONT_ORIGINS.has(window.location.origin))return {allowed:false,mode:'off'};
  if(action==='status'&&checking)return checking;
  const signal=viewAdsDeclined('',navigator.globalPrivacyControl,navigator.doNotTrack);
  if(signal||action==='deny'){clearBrowserAdsGrant();eraseMetaClickCaches();try{document.cookie='anese_ads_block=1; Path=/; Max-Age=7776000; Secure; SameSite=Lax';}catch{}}
  const requestRevision=++revision;
  const work=(async()=>{
    try{
      const r=await fetch('/api/meta/ads-preference',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:signal?'deny':action}),keepalive:true});
      const result=await r.json();
      if(requestRevision!==revision)return {allowed:Boolean(browserAdsGrant()),mode:browserAdsMode()};
      verifiedBrowserGrant=r.ok&&result.allowed?adsGrant(document.cookie,navigator.globalPrivacyControl,navigator.doNotTrack):null;
      currentMode=verifiedBrowserGrant?result.mode:'off';if(!verifiedBrowserGrant)eraseMetaClickCaches();
      return {allowed:Boolean(verifiedBrowserGrant),mode:currentMode,failed:!r.ok};
    }catch{if(requestRevision===revision)clearBrowserAdsGrant();return {allowed:false,mode:'off',failed:true};}
    finally{window.dispatchEvent(new Event('anese-ads-preference'));}
  })();
  if(action==='status'){checking=work;try{return await work;}finally{checking=null;}}return work;
}
export function safeMetaUrl(value) {
  try {
    const url = new URL(value);
    if (!ANESE_STOREFRONT_ORIGINS.has(url.origin)) return null;
    const path = url.pathname;
    if (['/stripe-return', '/amazon-pay/return', '/afterpay/return'].includes(path)) return url.origin + '/success';
    if (!safeAdsPage(path)) return null;
    return url.origin + path;
  } catch { return null; }
}
