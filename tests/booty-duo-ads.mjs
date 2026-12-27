import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const context = vm.createContext({});
const mock = values => new vm.SyntheticModule(Object.keys(values), function () {
  for (const [key, value] of Object.entries(values)) this.setExport(key, value);
}, { context });
const modules = new Map([
  ['discountsStore', mock({getDiscounts: async () => [{code: 'TEST10', type: 'percent', value: 10}]})],
  ['promos', mock({findPromo: () => null})],
  ['uniqueDiscounts', mock({findUniqueDiscount: async () => null})],
]);
for (const name of ['products', 'newYearBogo', 'checkoutFallbackDiscount', 'shipping', 'puertoRicoShipping', 'shopPayQuote', 'validateCheckout', 'refreshCartPrices']) {
  modules.set(name, new vm.SourceTextModule(await fs.readFile(`lib/${name}.js`, 'utf8'), { context }));
}
async function load(name) {
  const module = modules.get(name);
  if (module.status === 'unlinked') await module.link(specifier => modules.get(specifier.slice(2)));
  if (module.status === 'linked') await module.evaluate();
  return module.namespace;
}
const { PRODUCTS, BOOTY_DUO_AD_OFFER: offer, getProductById, getCheckoutProductById, FREE_GIFT } = await load('products');
const { quoteShopPayCart } = await load('shopPayQuote');
const { validateCheckout } = await load('validateCheckout');
const { refreshCartPrices } = await load('refreshCartPrices');

const regular = getProductById('booty-duo');
assert.equal(regular.price, 58);
assert.equal(offer.price, 40.60);
assert.equal(offer.originalPrice, 58);
assert.equal(offer.name, regular.name, 'the packing list gets the actual product name');
assert.equal(getProductById(offer.id), undefined);
assert.ok(!PRODUCTS.some(item => item.id === offer.id), 'offer does not leak into shop or sitemap');
assert.equal(getCheckoutProductById(offer.id), offer);

const saved = refreshCartPrices([{...offer, price: 1, originalPrice: 1, quantity: 1}, {...regular, price: 1, quantity: 1}]);
assert.equal(saved[0].price, 40.60);
assert.equal(saved[0].originalPrice, 58);
assert.equal(saved[1].price, 58);
const advertisedCart = [{ id: offer.id, quantity: 1, price: 1 }];
const offerQuote = await quoteShopPayCart(advertisedCart);
assert.equal(offerQuote.items[0].id, 'booty-duo', 'paid order contains the canonical product ID');
assert.equal(offerQuote.items[0].offerId, offer.id, 'paid order retains the original offer for reporting');
assert.equal(offerQuote.items[0].name, regular.name);
assert.equal(regular.size, 'Two jars');
assert.match(regular.description, /That Booty Tho\./);
assert.match(regular.description, /collagen mask/);
assert.equal(offerQuote.subtotal, 40.60);
assert.equal(offerQuote.shipping, 3);
assert.equal(offerQuote.total, 43.60);
assert.equal((await validateCheckout({ items: advertisedCart, amount: 43.60 })).total, 43.60);
await assert.rejects(validateCheckout({ items: advertisedCart, amount: 1 }), /order total changed/);
await assert.rejects(quoteShopPayCart([...advertisedCart, {id: FREE_GIFT.id, quantity: 1}]), /free gift requires/);
const regularQuote = await quoteShopPayCart([{ id: 'booty-duo', quantity: 1, price: 40.60 }, { id: FREE_GIFT.id, quantity: 1 }]);
assert.equal(regularQuote.total, 58);
assert.equal(regularQuote.shipping, 0);
assert.equal(regularQuote.items[1].price, 0);
const mixed = await quoteShopPayCart([
  { id: regular.id, quantity: 1 }, { id: offer.id, quantity: 1 }, { id: FREE_GIFT.id, quantity: 1 },
]);
assert.equal(mixed.total, 98.60);
assert.equal(mixed.shipping, 0);
assert.equal(mixed.items.length, 3);
assert.equal(mixed.items[0].id, mixed.items[1].id);
assert.equal(mixed.items[0].price, 58);
assert.equal(mixed.items[1].price, 40.60);
assert.equal(mixed.items[2].price, 0);
const withCode = await quoteShopPayCart(advertisedCart, 'TEST10');
assert.equal(withCode.discount, 4.06);
assert.equal(withCode.total, 39.54);
const two = await quoteShopPayCart([{ id: offer.id, quantity: 2 }, { id: FREE_GIFT.id, quantity: 1 }]);
assert.equal(two.total, 81.2);
assert.equal(two.shipping, 0);
console.log('PASS separate Booty Duo catalog and checkout prices, original price refresh, shipping, gift, valid codes and amount validation');
