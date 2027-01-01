import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import crypto from 'node:crypto';
import path from 'node:path';
const grant='a'.repeat(48);
const cookie='anese_ads_consent=granted.'+grant;
let appended=0;
const storage = (seed={}) => {
  const items=new Map(Object.entries(seed));
  return {getItem:k=>items.get(k)||null,setItem:(k,v)=>items.set(k,String(v)),removeItem:k=>items.delete(k)};
};
const browser=vm.createContext({URL,URLSearchParams,Date,Math,console,
  process:{env:{NEXT_PUBLIC_META_PIXEL_ID:'1947838263296973'}},
  window:{location:new URL('https://www.anese.co/product/hold-my-drink'),localStorage:storage({'anese-identity':JSON.stringify({email:'old@example.test'})}),sessionStorage:storage({'anese-session-id':'synthetic-tab-id'})},
  navigator:{},document:{cookie:'',querySelector:()=>appended ? {} : null,createElement:()=>({}),head:{appendChild:()=>{appended++;}}},
});
const cache=new Map();
async function load(file,context=browser,modules=cache) {
  if(modules.has(file)) return modules.get(file);
  const mod=new vm.SourceTextModule(await fs.readFile(file,'utf8'),{context}); modules.set(file,mod);
  await mod.link(async spec => {
    if(spec==='crypto') return new vm.SyntheticModule(['default','createHash','randomBytes'],function(){this.setExport('default',crypto);this.setExport('createHash',crypto.createHash);this.setExport('randomBytes',crypto.randomBytes)},{context});
    return load(path.join(path.dirname(file), spec + '.js'),context,modules);
  });
  return mod;
}
const pixel=await load('lib/fbPixel.js');await pixel.evaluate();
const identity=cache.get('lib/identity.js').namespace, fb=pixel.namespace;
assert.equal(identity.getIdentity().email,'');assert.equal(browser.window.localStorage.getItem('anese-identity'),null);
assert.equal(fb.fbTrack('PageView'),false);assert.equal(appended,0);
browser.document.cookie=cookie;assert.equal(fb.fbTrack('PageView'),true);assert.equal(appended,1);
const queue=browser.window.fbq.queue;assert.equal(queue[0][0],'init');assert.equal(Object.keys(queue[0][2]).length,0);
identity.rememberIdentity({email:'  Current@Example.Test  '});fb.refreshPixelIdentity(undefined);
assert.equal(queue[2][0],'init');assert.equal(queue[2][2].em,'current@example.test');assert.equal(queue[2][2].external_id,'synthetic-tab-id');
assert.equal(browser.window.localStorage.getItem('anese-identity'),null);
assert.equal(fb.fbTrack('Purchase',{value:28},'purchase-synthetic'),true);assert.equal(queue.at(-1)[3].eventID,'purchase-synthetic');
identity.rememberIdentity({email:'someone-else@example.test'});assert.equal(fb.fbTrack('Purchase',{value:28},'second'),false);assert.equal(queue.at(-1)[0],'consent');
const consent=cache.get('lib/metaStorefront.js').namespace;
assert.equal(consent.adsGrant(cookie,'1'),null);assert.equal(consent.adsGrant(cookie,undefined,'1'),null);
assert.equal(consent.adsGrant(cookie+'; anese_ads_block=1'),null);
assert.equal(consent.adsGrant(cookie+'; '+cookie),null);
assert.equal(consent.adsGrant('anese_ads_consent=granted'),null);
assert.equal(consent.safeMetaUrl('https://www.anese.co/stripe-return?session_id=private'),'https://www.anese.co/success');
assert.equal(consent.safeMetaUrl('https://aneseskin.com/checkout?email=private'),'https://aneseskin.com/checkout');
assert.equal(consent.safeMetaUrl('https://other.example.test/checkout'),null);
console.log('PASS browser explicit consent, legacy identity purge, late matching, event ID, identity switch revocation and safe URLs.');

let graph=[], status=[], store=new Map();let unavailable=false;
const env={NEXT_PUBLIC_META_PIXEL_ID:'1947838263296973',META_CAPI_ACCESS_TOKEN:'legacy-fixture',KV_REST_API_URL:'https://mock-kv.invalid',KV_REST_API_TOKEN:'fixture'};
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
const data=capi.buildUserData({}, {email:'  Current@Example.Test  ',externalId:'synthetic-tab-id'});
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
