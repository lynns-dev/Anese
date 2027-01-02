import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const kv = new Map(); let writes = 0; let orders = []; let failLedger = false;
const env = { STRIPE_CHECKOUT_ORIGIN: 'https://anese.co', STRIPE_CHECKOUT_ENABLED: 'true', STRIPE_SECRET_KEY: 'mock', STRIPE_WEBHOOK_SECRET: 'mock', KV_REST_API_URL: 'https://kv.invalid', KV_REST_API_TOKEN: 'mock' };
const context = vm.createContext({ process: {env}, console, URL, Intl, Date, Set, JSON, Math, fetch: async (_url, opts) => { const [op,key,value,...args] = JSON.parse(opts.body); let result; if(op==='GET') result=kv.get(key)||null; if(op==='DEL'){ kv.delete(key); result=1; } if(op==='SET'){ if(args.includes('NX')&&kv.has(key)) result=null; else {kv.set(key,value);result='OK';} } return {ok:true,json:async()=>({result})}; }});
const mock = values=>new vm.SyntheticModule(Object.keys(values),function(){for(const [k,v] of Object.entries(values))this.setExport(k,v);},{context});
const mods={ './metaAdsGrant':mock({activeAdsGrant:async()=>false,verifiedRequestAdsGrant:async()=>null}), './metaStorefront': new vm.SourceTextModule(await fs.readFile('lib/metaStorefront.js','utf8'),{context}), './stripeExpressCheckout': new vm.SourceTextModule(await fs.readFile('lib/stripeExpressCheckout.js', 'utf8'), { context }), './stripeExperimentPurchase':mock({recordStripeExperimentPurchase:async()=>{}}), './stripeServer':mock({retrieveAcrossStripeAccounts:async read=>({result:await read({}),account:'legacy'})}), './analyticsStore':mock({getOrders:async()=>orders}), './orderFulfillment':mock({fulfillOrder:async order=>{writes++;if(!failLedger)orders.push(order);}}) };
const mod = new vm.SourceTextModule(await fs.readFile('lib/stripeCheckout.js','utf8'),{context}); await mod.link(spec=>mods[spec]); await mod.evaluate();
const complete=mod.namespace.completeStripeSession;
const pending={origin:'https://anese.co',stripeSessionId:'cs_test_a',amount:25,items:[{id:'p',quantity:1,price:25}],eventId:'e'};
const session={livemode:true,id:'cs_test_a',client_reference_id:'r',payment_status:'paid',currency:'usd',amount_total:2500,payment_intent:'pi_a',metadata:{origin:'https://anese.co'}};
kv.set('stripe:pending:r',JSON.stringify(pending));
assert.equal(await complete({...session,payment_status:'unpaid'},{}),null);assert.equal(writes,0);
await assert.rejects(complete({...session,amount_total:1},{}),/total mismatch/);assert.equal(writes,0);
await assert.rejects(complete({...session,id:'cs_other'},{}),/identity mismatch/);
await assert.rejects(complete({...session,metadata:{origin:'https://other.test'}},{}),/another store/);
const legacyPurchase=await complete(session,{}); assert.equal(legacyPurchase.orderId,'pi_a'); assert.equal(legacyPurchase.eventId,'e'); assert.equal(writes,1);
await complete(session,{});assert.equal(writes,1);
kv.delete('stripe:fulfilled:pi_a');await complete(session,{});assert.equal(writes,1,'existing durable order prevents replay');
orders=[];kv.delete('stripe:fulfilled:pi_a');failLedger=true;
await assert.rejects(complete(session,{}),/not yet recorded/);assert.equal(kv.has('stripe:fulfilled:pi_a'),false,'failed ledger must retry');
kv.set('stripe:lock:pi_a','1');await assert.rejects(complete(session,{}),/in progress/);
const endpoint=await fs.readFile('pages/api/stripe/session.js','utf8'); assert.ok(endpoint.includes('await validateCheckout(body)')); assert.ok(endpoint.includes('req.headers.origin !== origin')); assert.ok(endpoint.includes('count > 20'));
console.log('PASS Stripe unpaid, spoofed amount, session binding, store isolation, duplicate replay, durable ledger failure, concurrent lock, canonical pricing and origin/rate checks');
// Exercise session handler with stubbed canonical-pricing and Stripe services.
let sessionOptions;let sessionParams;let sessionsCreated=0;let count=1;let pendingWrites=[];
const routeContext=vm.createContext({process:{env},console,URL,Date,JSON,Math,Number,String,performance});
const routeMock = values=>new vm.SyntheticModule(Object.keys(values),function(){for(const [k,v] of Object.entries(values))this.setExport(k,v);},{context:routeContext});
const routeMods={
 '../../../lib/metaAdsGrant':routeMock({verifiedRequestAdsGrant:async()=>null}),
 '../../../lib/metaStorefront': new vm.SourceTextModule(await fs.readFile('lib/metaStorefront.js','utf8'),{context:routeContext}),
 '../../../lib/stripeExpressCheckout': new vm.SourceTextModule(await fs.readFile('lib/stripeExpressCheckout.js', 'utf8'), { context: routeContext }),
 '../../../lib/stripeExperimentPurchase':routeMock({snapshotExperimentAttribution:()=>null}),
 '../../../lib/ipFilter':routeMock({isExcludedTraffic:()=>false,isExcludedIp:()=>false,isOutsideServiceArea:()=>false}),
 '../../../lib/journeys':routeMock({visitorIdFrom:()=>null}),
 'crypto':routeMock({default:{randomUUID:()=> '0f254d42-1c2d-43eb-8f58-a6cf9edf1001',createHash:()=>({update:()=>({digest:()=> 'hash'})})}}),
 '../../../lib/stripeServer':routeMock({getStripeForNewCheckout:()=>({account:'legacy',stripe:{checkout:{sessions:{create:async (params, options)=>{sessionParams=params;sessionOptions=options;sessionsCreated++;return {id:'cs_test_new',client_secret:'cs_test_client_secret_mock'};}}}}})}),
 '../../../lib/validateCheckout':routeMock({validateCheckout:async body=>{if(body.amount!==25)throw new Error('total changed');return {total:25,items:pending.items};}}),
 '../../../lib/metaCapi':routeMock({getBrowserContext:()=>({})}),
 '../../../lib/stripeCheckout':routeMock({stripeCheckoutEnabled:()=>true,stripeKV:async command=>{if(command[0]==='INCR')return count;if(command[0]==='SET')pendingWrites.push(command);
    if(command[0]==='GET')return pendingWrites.findLast(write=>write[1]===command[1])?.[2] ?? null;
    return 'OK';}}),
};
const route=new vm.SourceTextModule(endpoint,{context:routeContext});await route.link(spec=>routeMods[spec]);await route.evaluate();
const body={amount:25,items:pending.items,email:'buyer@example.test',shipping:{name:'Test Buyer',address:'1 Test',city:'Test',zip:'90001',state:'CA'}};
async function call(origin, data=body){const res={setHeader(){}, status(n){this.code=n;return this;},json(x){this.data=x;return this;},end(){return this;}};await route.namespace.default({method:'POST',headers:{origin},body:data},res);return res;}
assert.equal((await call('https://attacker.test')).code,403);assert.equal(sessionsCreated,0);
assert.equal((await call(env.STRIPE_CHECKOUT_ORIGIN,{...body,amount:0.01})).code,400);assert.equal(sessionsCreated,0);
count=21;assert.equal((await call(env.STRIPE_CHECKOUT_ORIGIN)).code,429);assert.equal(sessionsCreated,0);
count=1;assert.equal((await call(env.STRIPE_CHECKOUT_ORIGIN)).code,200);assert.equal(sessionsCreated,1);assert.equal(JSON.parse(pendingWrites.at(-1)[2]).stripeSessionId,'cs_test_new');
console.log('PASS session API forged origin, invalid amount and rate limit prevent processor calls; confirmed session bound before redirect');

await assert.rejects(complete({...session,livemode:false},{}),/mode mismatch/); console.log('PASS test events rejected in live mode');

assert.equal(sessionParams.ui_mode,'elements');assert.ok(sessionParams.return_url.includes('/stripe-return'));assert.equal(sessionParams.success_url,undefined);assert.equal(sessionParams.cancel_url,undefined);assert.equal((await call(env.STRIPE_CHECKOUT_ORIGIN)).data.clientSecret,'cs_test_client_secret_mock');console.log('PASS native Elements session mode, return URL, client secret response; no hosted redirect');

assert.equal(sessionOptions.apiVersion,'2026-10-28.endive');console.log('PASS embedded session request explicitly pins compatible API version');

assert.equal(sessionParams.allowed_payment_method_types,undefined);assert.equal(sessionParams.payment_method_types,undefined);console.log('PASS current API uses Dashboard payment methods');

// Founder delivery replaces the standard shipping charge in the server quote.
const shippingModule = new vm.SourceTextModule(await fs.readFile('lib/shipping.js', 'utf8'), { context });
const validateModule = new vm.SourceTextModule(await fs.readFile('lib/validateCheckout.js', 'utf8'), { context });
const puertoRicoModule = new vm.SourceTextModule(await fs.readFile('lib/puertoRicoShipping.js', 'utf8'), { context });
await validateModule.link(spec => spec === './shipping' ? shippingModule : spec === './puertoRicoShipping' ? puertoRicoModule : mock({
  quoteShopPayCart: async ([subtotal]) => {
    const shipping = shippingModule.namespace.shippingFor(subtotal);
    return { subtotal, shipping, total: subtotal + shipping };
  },
}));
await validateModule.evaluate();
const { validateCheckout } = validateModule.namespace;
const { FOUNDER_DELIVERY } = shippingModule.namespace;
const founderOrder = { items: [25], amount: 1025, shipping: { method: FOUNDER_DELIVERY } };
const stripeOptions = { allowFounderDelivery: true };
assert.equal((await validateCheckout(founderOrder, stripeOptions)).shipping, 1000);
assert.equal((await validateCheckout({ ...founderOrder, items: [50], amount: 1050 }, stripeOptions)).total, 1050);
await assert.rejects(validateCheckout({ ...founderOrder, amount: 28 }, stripeOptions), /order total changed/);
await assert.rejects(validateCheckout(founderOrder), /Invalid shipping method/);
assert.equal((await validateCheckout({ items: [25], amount: 28 })).shipping, 3);
console.log('PASS founder delivery replaces paid or free standard shipping and rejects incorrect totals');

const deferred=await call(env.STRIPE_CHECKOUT_ORIGIN,{checkoutFlow:'delivery',amount:25,items:pending.items});
assert.equal(deferred.code,200);
assert.equal(deferred.data.sessionId,'cs_test_new');
assert.ok(deferred.data.deliveryReference);
assert.equal(sessionParams.customer_email,undefined);
assert.equal(sessionParams.phone_number_collection,undefined,'card checkout phone is optional');
assert.deepEqual(Array.from(sessionParams.shipping_address_collection.allowed_countries), ['US','PR']);
assert.equal(sessionParams.line_items[0].price_data.unit_amount,2500);
assert.equal(sessionParams.payment_method_types,undefined);
const deferredPending=JSON.parse(pendingWrites.at(-1)[2]);assert.equal(deferredPending.delivery,true);
assert.equal(deferredPending.shipping,null);assert.equal(deferredPending.email,null);
const phone={checkoutFlow:'delivery_phone',deliveryReference:deferred.data.deliveryReference,sessionId:deferred.data.sessionId,phone:'(787) 555-0199'};
assert.equal((await call('https://attacker.test',phone)).code,403);
assert.equal((await call(env.STRIPE_CHECKOUT_ORIGIN,{...phone,sessionId:'cs_test_other'})).code,404);
assert.equal((await call(env.STRIPE_CHECKOUT_ORIGIN,phone)).code,200);
assert.equal(pendingWrites.at(-1)[2],phone.phone);
const delayed={...session,client_reference_id:deferred.data.deliveryReference,id:'cs_test_new',payment_intent:'pi_deferred'};
failLedger=false;
kv.set(`stripe:pending:${delayed.client_reference_id}`,JSON.stringify(deferredPending));
kv.set(`stripe:delivery-phone:${delayed.client_reference_id}`,phone.phone);
await assert.rejects(complete(delayed,{}),/missing verified delivery/);
const contact={customer_details:{email:'returning@example.test'},collected_information:{shipping_details:{name:'Test',address:{country:'PR',state:'PR',city:'San Juan',postal_code:'00901',line1:'10 Test'}}}};
assert.equal((await complete({...delayed,...contact},{})).orderId,'pi_deferred');
assert.equal(orders.find(o=>o.id==='pi_deferred').shipping.phone,phone.phone);
console.log('PASS no-address session uses canonical amount and Stripe shipping collection; optional phone bound to session; paid delivery missing address cannot fulfill.');

// Existing sessions preserve previously issued IDs. New sessions use the
// paid PaymentIntent and the verified public storefront (not Stripe origin).

for (const [index, publicOrigin] of ['https://www.anese.co','https://aneseskin.com'].entries()) {
  const key = 'meta-' + index, paymentId = 'pi_meta_' + index;
  const payload = {...pending, metaSuccessOrigin:publicOrigin, eventId:'old-browser-id'};
  kv.set('stripe:pending:' + key, JSON.stringify(payload));
  const paid = {...session,client_reference_id:key,payment_intent:paymentId};
  const time = Math.floor(Date.now()/1000)-3;
  const countBefore = writes;
  const browserPurchase = await complete(paid,{},time);
  const forwarded = orders.find(x=>x.id===paymentId);
  assert.equal(browserPurchase.eventId, 'anese_purchase_' + paymentId);
  assert.equal(browserPurchase.eventId, forwarded.eventId);
  assert.equal(browserPurchase.orderId, forwarded.id);
  assert.equal(browserPurchase.eventSourceUrl, publicOrigin + '/success');
  assert.equal(forwarded.url, browserPurchase.eventSourceUrl);
  assert.equal(forwarded.metaPaidTime, time);
  assert.equal((await complete(paid,{},time+2)).eventId, browserPurchase.eventId);
  assert.equal(writes, countBefore+1, 'duplicate paid notification does not fulfill again');
}
console.log('PASS both live Anese origins, stable paid ID, paid time, and unchanged order identity.');
