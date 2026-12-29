import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
let now = Date.parse('2026-12-27T02:42:00Z');
const RealDate = Date;
class Clock extends RealDate { constructor(...args){super(...(args.length ? args : [now]));} static now(){return now;} }
const context = vm.createContext({ Date: Clock, Intl, console, process: { env: {} } });
const synthetic = (values) => new vm.SyntheticModule(Object.keys(values),function() {
  for (const [key, value] of Object.entries(values)) this.setExport(key, value);
},{context});
const mocks = {
  discountsStore: synthetic({getDiscounts: async () => [{code:'TEST15', type:'percent', value:15}]}),
  uniqueDiscounts: synthetic({findUniqueDiscount: async () => null}),
};
const cache = new Map();
const files = ['lib/products.js','lib/newYearBogo.js','lib/shipping.js','lib/puertoRicoShipping.js',
  'lib/checkoutAutoDiscount.js','lib/promos.js','lib/checkoutFallbackDiscount.js','lib/shopPayQuote.js',
  'lib/validateCheckout.js','pages/api/validate-discount.js'];
for (const file of files) cache.set(file, new vm.SourceTextModule(await fs.readFile(path.join(root,file),'utf8'), {context}));
async function load(file) {
  const mod = cache.get(file);
  if (mod.status === 'unlinked') await mod.link(spec => mocks[path.basename(spec)] || cache.get(path.join(path.dirname(file),spec+'.js')));
  if (mod.status === 'linked') await mod.evaluate();
  return mod;
}
const vmModule = await load('lib/validateCheckout.js');
const validate = vmModule.namespace.validateCheckout;
const quote = cache.get('lib/shopPayQuote.js').namespace.quoteShopPayCart;
const bogo = cache.get('lib/newYearBogo.js').namespace;
const promo = cache.get('lib/promos.js').namespace;
const cart = [
  {id:'that-booty-tho', quantity:1, price:0.01},
  {id:'down-with-the-thickness', quantity:1, price:0.01},
  {id:'gift', quantity:1, price:0}
];
assert.equal(bogo.isBogoLive(bogo.BOGO_START-1), false);
assert.equal(bogo.isBogoLive(bogo.BOGO_START), true);
assert.equal(bogo.BOGO_END, Date.parse('2027-01-05T08:00:00Z'));
assert.equal(bogo.isBogoLive(Date.parse('2027-01-01T08:00:00Z')), true);
assert.equal(bogo.isBogoLive(bogo.BOGO_END-1), true);
const expectedBanner = 'Buy ONE, Get one 50% OFF • Automatic • Ends 1/4';
assert.equal(bogo.BOGO_BANNER, expectedBanner);
assert.equal(bogo.BOGO_SHORT, expectedBanner);
assert.match(bogo.BOGO_TERMS, /Ends Jan 4, 11:59 pm PT/);
assert.equal(bogo.isBogoLive(bogo.BOGO_END), false);
assert.equal(promo.activePromo().automatic, true);
assert.equal(promo.activePromo().banner, expectedBanner);
assert.equal(promo.activePromo().short, expectedBanner);
assert.match(bogo.BOGO_TERMS, /Cannot be combined with discount codes/);
assert.equal(bogo.bogoDiscountCents(cart), 1400);
const q = await quote(cart);
assert.equal(q.subtotal, 63);
assert.equal(q.discount, 14);
assert.equal(q.discountCode, bogo.BOGO_CODE);
assert.equal(q.total, 49);
assert.equal((await validate({items:cart, amount:49})).total,49);
assert.equal((await quote(cart,bogo.BOGO_CODE)).total,49);
await assert.rejects(quote(cart,'TEST15'), /cannot be combined/);
await assert.rejects(quote(cart,['TEST15',bogo.BOGO_CODE]), /one discount code/);
await assert.rejects(validate({items:cart, amount:63}), /order total changed/);
await assert.rejects(validate({items:cart, amount:35}), /order total changed/);
await assert.rejects(validate({items:cart, amount:49, discountCode:'TEST15'}), /cannot be combined/);
const triple = await quote([{id:'that-booty-tho',quantity:3}]);
assert.equal(triple.discount,14); assert.equal(triple.total,70);
const four = await quote([{id:'that-booty-tho',quantity:2},{id:'down-with-the-thickness',quantity:2}]);
assert.equal(four.discount,31.5); assert.equal(four.total,94.5);
assert.equal((await quote([{id:'booty-duo',quantity:2}])).discount,0);
assert.equal((await quote([{id:'booty-duo-ad-offer',quantity:2}])).discount,0);
assert.equal((await quote([{id:'that-booty-tho',quantity:1}], 'TEST15')).discount,4.2);
assert.equal((await quote([{id:'booty-duo',quantity:1},{id:'that-booty-tho',quantity:1}])).discount,0);
await assert.rejects(quote([{id:'that-booty-tho',quantity:1}], bogo.BOGO_CODE), /no longer available/);
const handlerMod = await load('pages/api/validate-discount.js');
await handlerMod.evaluate();
const call = async body => { const res = {status(n){this.statusCode=n; return this;},json(x){this.body=x;return this;},setHeader(){}}; await handlerMod.namespace.default({method:'POST',body},res); return res.body; };
assert.equal((await call({code:'TEST15',cart,checkoutFallback:true})).blocked,true);
assert.equal((await call({code:bogo.BOGO_CODE,cart:[],checkoutFallback:true})).valid,false);
assert.equal((await call({code:'TEST15',cart:[]})).valid,true);
now = Date.parse('2027-01-04T23:59:00-08:00');
assert.equal((await quote(cart)).discount,14);
assert.equal((await quote(cart)).total,49);
await assert.rejects(quote(cart,'TEST15'), /cannot be combined/);
assert.equal((await call({code:'TEST15',cart,checkoutFallback:true})).blocked,true);
now = bogo.BOGO_END;
assert.equal(promo.activePromo()?.automatic,undefined);
assert.equal((await quote(cart)).discount,0);
assert.equal((await quote(cart,'TEST15')).discount,9.45);
await assert.rejects(quote(cart,bogo.BOGO_CODE),/no longer available/);
console.log('PASS New Year BOGO: Pacific date bounds, mixed/repeated/odd quantities, canonical prices, bundle/free-gift exclusions, no stacking or fallback, server totals and amount tampering, and expiry.');
