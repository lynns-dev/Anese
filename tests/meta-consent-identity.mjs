import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {isIP} from 'node:net';
import path from 'node:path';
const grant='a'.repeat(48);
const cookie='anese_ads_consent=granted.'+grant;
let appended=0;
const storage = (seed={}) => {
  const items=new Map(Object.entries(seed));
  return {getItem:k=>items.get(k)||null,setItem:(k,v)=>items.set(k,String(v)),removeItem:k=>items.delete(k)};
};
const browser=vm.createContext({URL,URLSearchParams,Date,Math,console,
  Event:class{},fetch:async()=>({ok:true,json:async()=>({allowed:true,mode:'explicit'})}),
  process:{env:{NEXT_PUBLIC_META_PIXEL_ID:'1947838263296973'}},
  window:{dispatchEvent:()=>{},location:new URL('https://www.anese.co/product/hold-my-drink'),localStorage:storage({'anese-identity':JSON.stringify({email:'old@example.test'})}),sessionStorage:storage({'anese-session-id':'synthetic-tab-id'})},
  navigator:{},document:{cookie:'',querySelector:()=>appended ? {} : null,createElement:()=>({}),head:{appendChild:()=>{appended++;}}},
});
const cache=new Map();
async function load(file,context=browser,modules=cache) {
  if(modules.has(file)) return modules.get(file);
  const mod=new vm.SourceTextModule(await fs.readFile(file,'utf8'),{context}); modules.set(file,mod);
  await mod.link(async spec => {
    if(spec==='node:net')return new vm.SyntheticModule(['isIP'],function(){this.setExport('isIP',isIP)},{context});
    if(spec==='crypto') return new vm.SyntheticModule(['default','createHash','randomBytes'],function(){this.setExport('default',crypto);this.setExport('createHash',crypto.createHash);this.setExport('randomBytes',crypto.randomBytes)},{context});
    return load(path.join(path.dirname(file), spec + '.js'),context,modules);
  });
  return mod;
}
const pixel=await load('lib/fbPixel.js');await pixel.evaluate();
const identity=cache.get('lib/identity.js').namespace, fb=pixel.namespace;
assert.equal(identity.getIdentity().email,'');assert.equal(browser.window.localStorage.getItem('anese-identity'),null);
assert.equal(fb.fbTrack('PageView'),false);assert.equal(appended,0);
browser.document.cookie=cookie;assert.equal(fb.fbTrack('PageView'),false);const consent=cache.get('lib/metaStorefront.js').namespace;await consent.updateAdsPreference();assert.equal(fb.fbTrack('PageView'),true);assert.equal(appended,1);
const queue=browser.window.fbq.queue;assert.equal(queue[1][0],'init');assert.equal(Object.keys(queue[1][2]).length,0);
identity.rememberIdentity({email:'  Current@Example.Test  '});fb.refreshPixelIdentity(undefined);
assert.equal(queue[3][0],'init');assert.equal(queue[3][2].em,'current@example.test');assert.equal(queue[3][2].external_id,'synthetic-tab-id');
assert.equal(browser.window.localStorage.getItem('anese-identity'),null);
assert.equal(fb.fbTrack('Purchase',{value:28},'purchase-synthetic'),true);assert.equal(queue.at(-1)[3].eventID,'purchase-synthetic');
identity.rememberIdentity({email:'someone-else@example.test'});assert.equal(fb.fbTrack('Purchase',{value:28},'second'),false);assert.equal(queue.at(-1)[0],'consent');
assert.equal(consent.adsGrant(cookie,'1'),null);assert.equal(consent.adsGrant(cookie,undefined,'1'),null);
assert.equal(consent.adsGrant(cookie+'; anese_ads_block=1'),null);
assert.equal(consent.adsGrant(cookie+'; '+cookie),null);
assert.equal(consent.adsGrant('anese_ads_consent=granted'),null);
assert.equal(consent.safeMetaUrl('https://www.anese.co/stripe-return?session_id=private'),'https://www.anese.co/success');
assert.equal(consent.safeMetaUrl('https://aneseskin.com/checkout?email=private'),'https://aneseskin.com/checkout');
assert.equal(consent.safeMetaUrl('https://other.example.test/checkout'),null);
console.log('PASS browser explicit consent, legacy identity purge, late matching, event ID, identity switch revocation and safe URLs.');

let graph=[], status=[], store=new Map();let unavailable=false;
const env={VERCEL:'1',VERCEL_ENV:'production',NEXT_PUBLIC_META_PIXEL_ID:'1947838263296973',META_CAPI_ACCESS_TOKEN:'legacy-fixture',KV_REST_API_URL:'https://mock-kv.invalid',KV_REST_API_TOKEN:'fixture'};
const server=vm.createContext({URL,console,Date,AbortSignal,process:{env},fetch:async (url,opts)=>{
 if(url.startsWith('https://graph.facebook.com/')) {graph.push(JSON.parse(opts.body));return {ok:true,json:async()=>({events_received:1})};}
 if(url.includes('/set/')) {status.push(JSON.parse(opts.body));return {ok:true,json:async()=>({result:'OK'})};}
 if(unavailable) throw Error('synthetic registry unavailable');
 const [op,key,value]=JSON.parse(opts.body);if(op==='SET')store.set(key,value);
 return {ok:true,json:async()=>({result:op==='SET'?'OK':store.get(key)||null})};
}});
const mods=new Map();const capiMod=await load('lib/metaCapi.js',server,mods);await capiMod.evaluate();
const capi=capiMod.namespace, registry=mods.get('lib/metaAdsGrant.js').namespace;
const validGrant=await registry.createAdsGrant();
const data=capi.buildUserData({userAgent:'Synthetic Browser'}, {email:'  Current@Example.Test  ',externalId:'synthetic-tab-id'});
assert.equal(data.em,crypto.createHash('sha256').update('current@example.test').digest('hex'));
const args={eventName:'Purchase',eventId:'purchase-synthetic',eventSourceUrl:'https://aneseskin.com/checkout?email=private-data',userData:data,customData:{currency:'USD',value:28}};
assert.equal((await capi.sendCapiEvent(args)).privacySkipped,true);
assert.equal((await capi.sendCapiEvent({...args,adsGrant:validGrant})).disabled,true,'legacy dataset token must not be reused');
assert.equal(graph.length,0);
env.META_CAPI_ACCESS_TOKEN_1947838263296973='fixture-dedicated-token';
assert.equal((await capi.sendCapiEvent({...args,adsGrant:validGrant})).ok,true);
assert.equal(graph[0].data[0].event_source_url,'https://aneseskin.com/checkout');
assert.equal(graph[0].data[0].event_id,'purchase-synthetic');
assert.equal(graph[0].data[0].user_data.external_id,'synthetic-tab-id');
assert.equal(status.at(-1).emailPresent,true);assert.equal(status.at(-1).externalIdPresent,true);
assert.equal(JSON.stringify(status).includes('synthetic-tab-id'),false);assert.equal(JSON.stringify(status).includes(data.em),false);
assert.equal(await registry.revokeAdsGrant(validGrant),true);
assert.equal((await capi.sendCapiEvent({...args,adsGrant:validGrant})).privacySkipped,true);
assert.equal(graph.length,1);
unavailable=true;assert.equal((await capi.sendCapiEvent({...args,adsGrant:validGrant})).privacySkipped,true);assert.equal(graph.length,1);
const purchaseMod=await load('lib/metaPurchase.js',server,mods);await purchaseMod.evaluate();
const result=await purchaseMod.namespace.sendOrderPurchase({id:'synthetic-order'}, {eventId:'historical'});
assert.equal(result.privacySkipped,true);assert.equal(graph.length,1);
console.log('PASS server grant capture and revocation, unknown historical purchase, dedicated credential guard, synthetic payload dedup and privacy-only diagnostics. No external calls.');

unavailable=false;
assert.equal(registry.regionalAdsPermission({headers:{'x-vercel-ip-country':'US'}}),null);
env.META_ADS_US_OPT_OUT_REGIONS='CA';assert.equal(registry.regionalAdsPermission({headers:{'x-vercel-ip-country':'US'}}),null);
env.META_ADS_US_OPT_OUT_REGIONS='ALL_US';assert.equal(registry.regionalAdsPermission({headers:{'x-vercel-ip-country':'US'}}),'ALL_US');
assert.equal(registry.regionalAdsPermission({headers:{'x-vercel-ip-country-region':'CA'}}),null);
assert.equal(registry.regionalAdsPermission({headers:{'x-vercel-ip-country':'GB'}}),null);
const region=await registry.createAdsGrant('regional','ALL_US');
const regionalRequest={headers:{host:'www.anese.co','x-vercel-ip-country':'US',cookie:'anese_ads_consent=granted.'+region}};
assert.equal(await registry.verifiedRequestAdsGrant(regionalRequest),region);
assert.equal(await registry.verifiedRequestAdsGrant({headers:{...regionalRequest.headers,'sec-gpc':'1'}}),null);
assert.equal(await registry.verifiedRequestAdsGrant({headers:{...regionalRequest.headers,'x-vercel-ip-country':'GB'}}),null);
const route=await load('pages/api/meta/ads-preference.js',server,mods);await route.evaluate();
async function preference(action,headers={}){
 const res={setHeader(k,v){this[k]=v},status(code){this.code=code;return this},json(body){this.body=body;return this},end(){return this}};
 await route.namespace.default({method:'POST',headers:{origin:'https://www.anese.co',host:'www.anese.co','sec-fetch-site':'same-origin',...headers},body:{action}},res);return res;
}
assert.equal((await preference('status',{'x-vercel-ip-country':'US'})).body.mode,'regional');
assert.equal((await preference('status',{})).body.allowed,false);
assert.equal((await preference('status',{'x-vercel-ip-country':'US','sec-gpc':'1'})).body.allowed,false);
assert.equal((await preference('allow',{'x-vercel-ip-country':'GB'})).body.mode,'explicit');
const purchaseGrant=await registry.createAdsGrant(),now=Date.now(),stamp=String(now-5000),click='SyntheticClickABC123';
const browserContext=capi.getBrowserContext({headers:{'x-vercel-forwarded-for':'203.0.113.8','user-agent':'Synthetic Browser/1.0'},cookies:{_fbp:'fb.1.'+stamp+'.123456789',_fbc:'fb.2.'+stamp+'.'+click}});
const order={status:'paid',id:'synthetic-paid-01',createdAt:new Date(now).toISOString(),amount:42,email:' Buyer@Example.Test ',shipping:{name:'Valéry O’Neil',phone:'(650) 555-1212',city:' San José ',state:'CA',zip:'94025-1234',country:'US',address:'Do not transmit street'},items:[{id:'hold-my-drink',quantity:1,price:42}]};
const meta={adsGrant:purchaseGrant,datasetId:'1947838263296973',eventId:'synthetic-paid-event',eventTime:Math.floor(now/1000),url:'https://www.anese.co/success?session_id=private',sessionId:'synthetic-tab-id',browser:browserContext};
assert.equal((await purchaseMod.namespace.sendOrderPurchase(order,meta)).sent,true);
const entry=graph.at(-1).data[0],fields=entry.user_data,sha=v=>crypto.createHash('sha256').update(v,'utf8').digest('hex');
for(const [key,v] of Object.entries({em:'buyer@example.test',ph:'16505551212',fn:'valéry',ln:'oneil',ct:'sanjosé',st:'ca',zp:'94025',country:'us'}))assert.equal(fields[key],sha(v),key);
assert.equal(fields.client_ip_address,'203.0.113.8');assert.equal(fields.client_user_agent,'Synthetic Browser/1.0');assert.equal(fields.external_id,'synthetic-tab-id');assert.equal(fields.fbc,'fb.2.'+stamp+'.'+click);assert.equal(fields.fbp,'fb.1.'+stamp+'.123456789');
assert.equal(entry.event_id,meta.eventId);assert.equal(entry.event_time,meta.eventTime);assert.equal(entry.event_source_url,'https://www.anese.co/success');assert.equal(entry.custom_data.order_id,order.id);assert.equal(entry.custom_data.value,42);
assert.equal(JSON.stringify(entry).includes(order.shipping.address),false);
for(const value of Object.values(fields))assert.equal(JSON.stringify(status).includes(value),false);
assert.equal(status.at(-1).matchFieldsPresent.fn,true);
assert.equal(Object.keys(capi.buildUserData({clientIp:'10.0.0.1',fbp:'bad',fbc:'bad'},{email:'bad@',phone:'000',shipping:{name:'Mary Jane Smith',city:'123',state:'ZZ',zip:'bad'}})).length,0);
assert.equal(purchaseMod.namespace.fbcFromAttribution({createdAt:order.createdAt,attribution:{fbclid:click}}),null);
const count=graph.length;
for(const blocked of [{...order,status:'refunded'},{...order,knownMinor:true},{...order,items:[{id:'that-booty-tho',quantity:1,price:42}]}])assert.equal((await purchaseMod.namespace.sendOrderPurchase(blocked,meta)).privacySkipped,true);
assert.equal((await purchaseMod.namespace.sendOrderPurchase(order,{...meta,browser:{}})).privacySkipped,true);
await registry.revokeAdsGrant(purchaseGrant);assert.equal((await purchaseMod.namespace.sendOrderPurchase(order,meta)).privacySkipped,true);
env.VERCEL_ENV='preview';assert.equal((await capi.sendCapiEvent({...args,adsGrant:region})).privacySkipped,true);assert.equal(graph.length,count);
console.log('PASS regional ALL_US, country unknown, GPC and consent revocation, confirmed purchase normalized contact, raw browser data, no identifiers in diagnostics, sensitive/nonpaid/minor/preview exclusion.');
