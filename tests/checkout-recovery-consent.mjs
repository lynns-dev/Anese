import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
const env={VERCEL_ENV:'production',KV_REST_API_URL:'https://synthetic.invalid',KV_REST_API_TOKEN:'fixture'};
const store=new Map();let writes=0;
const context=vm.createContext({URL,Date,console,process:{env},fetch:async(url,opts)=>{
 const key=new URL(url).pathname.slice(5);
 if(opts.method==='POST'){store.set(key,opts.body);writes++;return {ok:true,json:async()=>({result:'OK'})}}
 return {ok:true,json:async()=>({result:store.get(key)||null})};
}});
const mods=new Map();let added=[],started=[],cancelled=[],existing=null;
const subscriber=new vm.SyntheticModule(['findSubscriber','addSubscriberManually','recordCheckoutStarted','cancelCheckoutRecovery'],function(){
 this.setExport('findSubscriber',async()=>existing);this.setExport('addSubscriberManually',async email=>{added.push(email);return {status:'subscribed'}});this.setExport('recordCheckoutStarted',async email=>started.push(email));this.setExport('cancelCheckoutRecovery',async email=>cancelled.push(email));
},{context});
async function load(file){if(mods.has(file))return mods.get(file);const m=new vm.SourceTextModule(await fs.readFile(file,'utf8'),{context});mods.set(file,m);await m.link(async spec=>spec.endsWith('/subscribersStore')?subscriber:load(path.normalize(path.join(path.dirname(file),spec+'.js'))));return m;}
const lead=await load('pages/api/checkout-lead.js');await lead.evaluate();
const capture=await load('pages/api/email/checkout-capture.js');await capture.evaluate();
const sync=await load('lib/email/leadsSync.js');await sync.evaluate();
const call=async(mod,body,headers={})=>{const res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this},end(){return this}};await mod.namespace.default({method:'POST',headers:{origin:'https://www.anese.co',host:'www.anese.co',...headers},body},res);return res;};
await call(lead,{email:'bad@',marketingConsent:true});assert.equal(writes,0);
await call(lead,{email:' TEST@Example.test ',marketingConsent:false,source:'checkout',url:'/checkout?payment_secret=private'});
const records=JSON.parse(store.get('checkout_leads'));assert.equal(records.length,1);assert.equal(records[0].email,'test@example.test');assert.equal(records[0].marketingConsent,false);assert.equal(records[0].url,'/checkout');
await call(capture,{email:'test@example.test',consent:false});await call(capture,{email:'test@example.test',consent:'true'});assert.equal(added.length,0);assert.equal(started.length,0);
for(const status of ['unsubscribed','suppressed','pending']){existing={status};await call(capture,{email:'test@example.test',consent:true});assert.equal(added.length,0);assert.equal(started.length,0);}
existing={status:'subscribed'};await call(capture,{email:'test@example.test',consent:true});assert.equal(started.length,1);
await call(capture,{email:'test@example.test',consent:false,withdraw:true});assert.equal(cancelled.length,1);
existing=null;await call(capture,{email:'new@example.test',consent:true});assert.equal(added.length,1);assert.equal(started.length,2);
await call(lead,{email:'another@example.test',marketingConsent:true});assert.equal((await sync.namespace.syncStoreLeads()).subscribersSynced,0);assert.equal(added.length,1);
env.VERCEL_ENV='preview';assert.equal((await call(capture,{email:'preview@example.test',consent:true})).code,403);assert.equal((await call(lead,{email:'preview@example.test',marketingConsent:true})).code,403);assert.equal(started.length,2);
const cron=await fs.readFile('pages/api/cron/email-automations.js','utf8');assert.ok(cron.includes('!sub.checkoutRecoveryConsentAt'));assert.ok(cron.includes("process.env.VERCEL_ENV!=='production'"));
console.log('PASS valid lead, sanitized URL, no blind import, opt-in and unsubscribe/suppression, withdrawal and preview guard; no emails.');
