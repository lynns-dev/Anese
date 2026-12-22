// Run with node --experimental-vm-modules tests/stripe-migration.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const env = { STRIPE_SECRET_KEY: 'sk_test_old', STRIPE_WEBHOOK_SECRET: 'whsec_old', STRIPE_CHECKOUT_MODE: 'test' };
const ctx = vm.createContext({ process: { env } });
let accounts = 0;
let targetAccount = 'acct_new';
let legacyAccountBlocked = false;
let legacyAccountReads = 0;
const Stripe = class {
  constructor(key) {
    this.key = key;
    this.accounts = { retrieve: async () => {
      accounts++;
      if (key === 'sk_test_old') {
        legacyAccountReads++;
        if (legacyAccountBlocked) throw new Error('Accounts Read denied');
      }
      return { id: key === 'sk_test_old' ? 'acct_old' : targetAccount, charges_enabled: true, payouts_enabled: true };
    }};
    this.webhooks = { constructEvent: (payload, signature, secret) => {
      if (signature !== secret) throw new Error('bad signature');
      return payload;
    } };
  }
};
const mod = new vm.SourceTextModule(await fs.readFile('lib/stripeServer.js','utf8'), { context: ctx });
await mod.link(() => new vm.SyntheticModule(['default'], function () { this.setExport('default', Stripe); }, { context: ctx }));
await mod.evaluate();
const api = mod.namespace;
assert.equal((await api.getStripeForNewCheckout()).account, 'legacy');
assert.equal(accounts, 0);
assert.equal(api.verifyStripeCheckoutEvent('event','whsec_old').account, 'legacy');
assert.throws(() => api.verifyStripeCheckoutEvent('event','wrong'), /bad signature/);
Object.assign(env, { STRIPE_MIGRATION_ENABLED:'true', STRIPE_MIGRATION_SECRET_KEY:'sk_test_new',
  NEXT_PUBLIC_STRIPE_MIGRATION_PUBLISHABLE_KEY:'pk_live_wrong_mode', STRIPE_MIGRATION_WEBHOOK_SECRET:'whsec_new',
  STRIPE_MIGRATION_ACCOUNT_ID:'acct_new' });
assert.equal((await api.getStripeForNewCheckout()).account, 'legacy', 'old tabs continue using their existing browser key');
await assert.rejects(() => api.getStripeForNewCheckout(true), /configuration/);
env.NEXT_PUBLIC_STRIPE_MIGRATION_PUBLISHABLE_KEY = 'pk_test_new';
targetAccount = 'acct_old';
await assert.rejects(() => api.getStripeForNewCheckout(true), /expected active account/);
targetAccount = 'acct_new';
legacyAccountBlocked = true;
await assert.rejects(() => api.getStripeForNewCheckout(true), /Accounts Read denied/);
env.STRIPE_LEGACY_ACCOUNT_ID = 'invalid';
await assert.rejects(() => api.getStripeForNewCheckout(true), /Legacy Stripe account configuration/);
env.STRIPE_LEGACY_ACCOUNT_ID = 'acct_new';
await assert.rejects(() => api.getStripeForNewCheckout(true), /expected active account/);
env.STRIPE_LEGACY_ACCOUNT_ID = 'acct_old';
const legacyReadsBefore = legacyAccountReads;
assert.equal((await api.getStripeForNewCheckout(true)).publishableKey, 'pk_test_new');
assert.equal(legacyAccountReads, legacyReadsBefore, 'verified legacy ID avoids querying restricted old key');
assert.equal(api.verifyStripeCheckoutEvent('event','whsec_new').account, 'migration');
env.STRIPE_MIGRATION_ENABLED = 'false';
assert.equal((await api.getStripeForNewCheckout(true)).account, 'legacy');
assert.equal(api.verifyStripeCheckoutEvent('event','whsec_new').account, 'migration');
let calls = [];
await assert.rejects(api.retrieveAcrossStripeAccounts(async client => {
  calls.push(client.key);
  throw new Error('timeout');
}), /timeout/);
assert.deepEqual(calls, ['sk_test_old']);
calls = [];
const resolved = await api.retrieveAcrossStripeAccounts(async client => {
  calls.push(client.key);
  if (client.key === 'sk_test_old') throw Object.assign(new Error('missing'), { type:'StripeInvalidRequestError', statusCode:404, code:'resource_missing' });
  return 'found';
});
assert.deepEqual(calls, ['sk_test_old', 'sk_test_new']);
assert.equal(resolved.result, 'found');
assert.equal(resolved.account, 'migration');
console.log('PASS migration is default off, fails closed, verifies account, accepts signed old/new events, and switches account only for exact missing read.');
