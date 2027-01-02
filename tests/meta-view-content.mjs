import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

let sent = [], held = new Set();
const context = vm.createContext({
  URL, console, process:{env:{KV_REST_API_URL:'https://kv.invalid',KV_REST_API_TOKEN:'fixture'}},
  fetch: async (_url, opt) => {
    const args = JSON.parse(opt.body);
    const key = args[4];
    const fresh = !held.has(key); held.add(key);
    return {ok:true,json:async()=>({result:fresh?1:0})};
  },
});
const mock = values=>new vm.SyntheticModule(Object.keys(values),function(){for(const[k,v]of Object.entries(values))this.setExport(k,v);},{context});
const modules = {
  'node:crypto': mock({createHash}),
  '../../../lib/products': mock({getProductById:(id)=>({id,price:31})}),
  '../../../lib/metaAdsGrant':mock({verifiedRequestAdsGrant:async req=>req.headers?.cookie?.includes('granted.')&&req.headers['sec-gpc']!=='1'?'a'.repeat(48):null}),
  '../../../lib/metaStorefront': new vm.SourceTextModule(await fs.readFile('lib/metaStorefront.js','utf8'),{context}),
  '../../../lib/metaCapi':mock({
    getRequestUserData:(req,{externalId})=>({client_user_agent:req.headers['user-agent'],client_ip_address:'192.0.2.1',...(externalId?{external_id:externalId}:{})}),
    sendCapiEvent:async opts=>{sent.push(opts);return {ok:true};},
  }),
  '../../../lib/ipFilter':mock({isExcludedIp:()=>false,isOutsideServiceArea:req=>req.headers.country==='outside'}),
};
const route=new vm.SourceTextModule(await fs.readFile('pages/api/track/view-content.js','utf8'),{context});
await route.link(spec=>modules[spec]);await route.evaluate();
const main='https://www.anese.co', alt='https://aneseskin.com';
const call=async ({origin=main, host=new URL(origin).host,productId='hold-my-drink',refPath='/product/'+productId,eventId='synthetic-event001',method='POST',headers={},sessionId='test-session01'}={})=>{
  const req={method,headers:{origin,host,referer:origin+refPath,'user-agent':'synthetic test','sec-fetch-site':'same-origin',cookie:'anese_ads_consent=granted.'+'a'.repeat(48),...headers},
    body:{productId,eventId,sessionId,email:'never-forward@example.test',city:'Test City',external_id:'untrusted',value:999}};
  const res={setHeader(){},status(code){this.code=code;return this;},end(){return this;}};
  await route.namespace.default(req,res);return res.code;
};
assert.equal(await call({method:'GET'}),405);
assert.equal(await call({origin:'https://elsewhere.invalid'}),403);
assert.equal(await call({host:'example.invalid'}),403);
await call({headers:{cookie:''}});
await call({headers:{'sec-gpc':'1'}});
await call({headers:{cookie:'anese_ads_consent=denied'}});
await call({headers:{country:'outside'}});
await call({productId:'that-booty-tho'});
await call({refPath:'/booty-acne'});
assert.equal(sent.length,0);
assert.equal(await call({refPath:'/product/hold-my-drink?checkout=private'}),204);
assert.equal(await call(),204);
assert.equal(sent.length,1);
assert.equal(sent[0].eventName,'ViewContent');
assert.equal(sent[0].eventId,'synthetic-event001');
assert.equal(sent[0].eventSourceUrl,'https://www.anese.co/product/hold-my-drink');
assert.equal(sent[0].customData.value,31);
assert.deepEqual(Object.keys(sent[0].userData).sort(),['client_ip_address','client_user_agent','external_id']);
assert.equal(sent[0].userData.external_id,'test-session01');
assert.equal(JSON.stringify(sent[0]).includes('private'),false);
await call({origin:alt,eventId:'synthetic-event002',sessionId:null});
assert.equal(sent.length,2);
assert.equal(sent[1].eventSourceUrl,'https://aneseskin.com/product/hold-my-drink');
assert.equal(sent[1].userData.external_id,undefined,'anonymous views may use request signals only');
console.log('PASS CAPI guarded origins, allowed products, opt-outs, anonymous views, payload, and dedup reservation. No real Meta requests.');

const clientCalls=[], posts=[];
const browser = vm.createContext({
  URL,Event:class{},window:{dispatchEvent:()=>{},location:new URL(main+'/product/hold-my-drink')}, document:{cookie:'anese_ads_consent=granted.'+'a'.repeat(48)}, navigator:{},
  fetch:async (url,options)=>{if(url==='/api/meta/ads-preference')return {ok:true,json:async()=>({allowed:true,mode:'explicit'})};posts.push({url,body:JSON.parse(options.body)});},
});
const browserMock = values=>new vm.SyntheticModule(Object.keys(values),function(){for(const[k,v]of Object.entries(values))this.setExport(k,v);},{context:browser});
const browserModules={
  './metaStorefront':new vm.SourceTextModule(await fs.readFile('lib/metaStorefront.js','utf8'),{context:browser}),
  './fbPixel':browserMock({fbTrack:(...args)=>{clientCalls.push(args);return true;},generateEventId:()=> 'synthetic-client-event'}),
  './session':browserMock({getSessionId:()=> 'test-session01'}),
};
const client = new vm.SourceTextModule(await fs.readFile('lib/metaViewContentClient.js','utf8'),{context:browser});
await client.link(spec=>browserModules[spec]);await client.evaluate();
await browserModules['./metaStorefront'].namespace.updateAdsPreference();
client.namespace.trackProductView({id:'hold-my-drink',price:31,name:'Synthetic product'});
assert.equal(clientCalls[0][0],'ViewContent');
assert.equal(posts[0].body.eventId,clientCalls[0][2]);
assert.equal(posts[0].url,'/api/track/view-content');
assert.deepEqual(Object.keys(posts[0].body).sort(),['eventId','productId','sessionId']);
browser.navigator.globalPrivacyControl=true;
client.namespace.trackProductView({id:'hold-my-drink',price:31});
assert.equal(clientCalls.length,1);
assert.equal(posts.length,1);
console.log('PASS browser Pixel and server request share the exact event ID; no contact data sent from the product page.');
