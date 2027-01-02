// Run with node --experimental-vm-modules tests/checkout-phone.mjs.
// Render the shared checkout form and exercise payment recording without network or a real charge.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { transformSync } = require('next/dist/compiled/babel/core');
const context = vm.createContext({ console, process: { env: {} } });
const mock = values => new vm.SyntheticModule(Object.keys(values), function () {
  for (const [key, value] of Object.entries(values)) this.setExport(key, value);
}, { context });
const src = async path => new vm.SourceTextModule(await readFile(path, 'utf8'), { context });

const { code } = transformSync(await readFile('components/AddressFields.jsx', 'utf8'), {
  filename: 'AddressFields.jsx', babelrc: false, configFile: false,
  presets: [[require.resolve('next/babel'), { 'preset-env': { modules: false, targets: { node: 'current' } }, 'preset-react': { runtime: 'classic' } }]],
});
const fields = new vm.SourceTextModule(code, { context });
await fields.link(spec => {
  if (spec.startsWith('@babel/runtime/')) return mock({ default: require('next/dist/compiled/' + spec) });
  if (spec === 'react') return mock({ default: React });
  if (spec.includes('puertoRicoShipping')) return mock({ isPuertoRicoZip: () => false });
  if (spec.includes('addressAutocomplete')) return mock({ fetchAddressSuggestions: () => [] });
  if (spec.includes('theme')) return mock({ T: { ink: '#000', soft: '#333' } });
  throw new Error('Unknown dependency ' + spec);
});
await fields.evaluate();
const shipping = { name: 'Test Shopper', firstName: 'Test', lastName: 'Shopper', address: '1 Example Way', apt: '', city: 'Los Angeles', state: 'CA', zip: '90001' };
for (const simplified of [true, false]) {
  for (const idPrefix of ['ship', 'bill']) {
    for (const value of [shipping, { ...shipping, phone: '555-0100' }]) {
      const markup = renderToStaticMarkup(React.createElement(fields.namespace.default, { value, onChange() {}, inputStyle: {}, idPrefix, simplified }));
      assert.doesNotMatch(markup, /phone|autocomplete="[^"]* tel"|555-0100/i);
      assert.match(markup, /placeholder="Address"/);
      assert.match(markup, /placeholder="ZIP code"/);
      assert.match(markup, simplified ? /placeholder="Full name"/ : /placeholder="First name"/);
      assert.match(markup, /required/);
    }
  }
}
for (const page of ['pages/checkout.jsx', 'pages/checkout-qb.jsx', 'pages/offer3.jsx']) {
  const source = await readFile(page, 'utf8');
  assert.match(source, /<AddressFields\b/, page);
  assert.doesNotMatch(source, /placeholder="Phone|autoComplete="tel/i, page);
}
console.log('PASS all checkout routes use a shipping/billing form rendered without phone; existing phone data is not displayed or changed.');

const records = [];
let charges = 0;
const square = await src('pages/api/square-checkout.js');
await square.link(spec => {
  if (spec.includes('validateCheckout')) return mock({ validateCheckout: async () => ({ total: 25, items: [{ id: 'test', quantity: 1, price: 25 }] }) });
  if (spec.includes('squareServer')) return mock({ chargeCard: async (token, amount) => { assert.equal(token, 'test-token'); assert.equal(amount, 25); charges++; return { id: 'mock-payment', status: 'COMPLETED' }; } });
  if(spec.includes('metaAdsGrant'))return mock({verifiedRequestAdsGrant:async()=>null});
  if (spec.includes('metaStorefront')) return mock({requestAdsGrant:()=>null});
  if (spec.includes('orderFulfillment')) return mock({ fulfillOrder: async order => records.push(order) });
  if (spec.includes('webPush')) return mock({ sendPushToAdmins: async () => {} });
  throw new Error('Unknown dependency ' + spec);
});
await square.evaluate();
const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
await square.namespace.default({ method: 'POST', body: { token: 'test-token', amount: 25, items: [{ id: 'test', quantity: 1, price: 25 }], email: 'buyer@example.test', shipping } }, res);
assert.equal(res.code, 200);
assert.equal(charges, 1);
assert.equal(records[0].shipping.phone, '');
assert.equal(records[0].shipping.address, shipping.address);
assert.equal(records[0].shipping.zip, shipping.zip);
console.log('PASS mocked Square charge and order fulfillment accepts absent phone and preserves delivery details.');
