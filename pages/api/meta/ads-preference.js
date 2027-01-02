import {ANESE_STOREFRONT_ORIGINS,adsGrant,viewAdsDeclined} from '../../../lib/metaStorefront';
import {createAdsGrant,revokeAdsGrant,adsGrantMode,regionalAdsPermission,ADS_GRANT_TTL} from '../../../lib/metaAdsGrant';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).end();
  const {origin,host,cookie}=req.headers;
  if(process.env.VERCEL_ENV!=='production'||!ANESE_STOREFRONT_ORIGINS.has(origin)||new URL(origin).host!==host||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return res.status(403).json({allowed:false,mode:'off'});
  const action=req.body?.action;
  if(!['status','allow','deny'].includes(action))return res.status(400).json({allowed:false,mode:'off'});
  const oldGrant=typeof cookie==='string'?cookie.match(/(?:^|;\s*)anese_ads_consent=granted\.([a-f0-9]{48})(?:;|$)/)?.[1]:null;
  const signal=viewAdsDeclined('',req.headers['sec-gpc'],req.headers.dnt),blocked=viewAdsDeclined(cookie);
  const set=(value,denied=false)=>res.setHeader('Set-Cookie',['anese_ads_consent='+value+'; Path=/; Max-Age='+ADS_GRANT_TTL+'; Secure; SameSite=Lax','anese_ads_block='+(denied?'1; Max-Age='+ADS_GRANT_TTL:'0; Max-Age=0')+'; Path=/; Secure; SameSite=Lax']);
  if(signal||action==='deny'||(blocked&&action!=='allow')){
    const revoked=await revokeAdsGrant(oldGrant);set(revoked?'denied':oldGrant?'granted.'+oldGrant:'denied',true);
    return res.status(revoked?200:503).json({allowed:false,mode:'off'});
  }
  const region=regionalAdsPermission(req),current=await adsGrantMode(adsGrant(cookie));
  if(action==='status'&&(current==='explicit'||(region&&current==='regional:'+region)))return res.status(200).json({allowed:true,mode:current==='explicit'?'explicit':'regional'});
  if(oldGrant&&!await revokeAdsGrant(oldGrant))return res.status(503).json({allowed:false,mode:'off'});
  const mode=action==='allow'?'explicit':region?'regional':'off';
  if(mode==='off'){if(oldGrant)set('unknown');return res.status(200).json({allowed:false,mode});}
  const grant=await createAdsGrant(mode,region);if(!grant)return res.status(503).json({allowed:false,mode:'off'});
  set('granted.'+grant);return res.status(200).json({allowed:true,mode});
}
