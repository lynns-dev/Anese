// Server-side Stripe SDK singleton. STRIPE_SECRET_KEY's own prefix
// (sk_test_ vs sk_live_) tells Stripe which mode to charge in — unlike the
// QuickBooks integration this replaces, there's no separate environment
// flag that can drift out of sync with the credentials.

import Stripe from 'stripe';

let stripeInstance = null;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set.');
  if (!stripeInstance) stripeInstance = new Stripe(key);
  return stripeInstance;
}

let migrationClient;
export const migrationEnabled = () => process.env.STRIPE_MIGRATION_ENABLED === 'true';
export function migrationPublishableKey() {
  const mode = process.env.STRIPE_CHECKOUT_MODE === 'test' ? 'test' : 'live';
  const publicKey = process.env.NEXT_PUBLIC_STRIPE_MIGRATION_PUBLISHABLE_KEY;
  const secret = process.env.STRIPE_MIGRATION_SECRET_KEY;
  if (!publicKey?.startsWith(`pk_${mode}_`) ||
      ![ `sk_${mode}_`, `rk_${mode}_` ].some(prefix => secret?.startsWith(prefix)) ||
      !process.env.STRIPE_MIGRATION_WEBHOOK_SECRET?.startsWith('whsec_') ||
      !process.env.STRIPE_MIGRATION_ACCOUNT_ID?.startsWith('acct_') ||
      process.env.STRIPE_MIGRATION_WEBHOOK_SECRET === process.env.STRIPE_WEBHOOK_SECRET ||
      secret === process.env.STRIPE_SECRET_KEY) {
    throw new Error('Migration Stripe configuration does not match checkout mode.');
  }
  return publicKey;
}
export function getMigrationStripe() {
  const key = process.env.STRIPE_MIGRATION_SECRET_KEY;
  if (!key) throw new Error('Migration Stripe API key is missing.');
  if (!migrationClient) migrationClient = new Stripe(key);
  return migrationClient;
}
let verifiedAccount;
export async function getStripeForNewCheckout(supportsAccountRouting) {
  // Older open checkout tabs only know the legacy browser key. Keep their
  // new sessions on legacy rather than serving mismatched payment fields.
  if (supportsAccountRouting !== true || !migrationEnabled()) return { stripe: getStripe(), account: 'legacy' };
  const publishableKey = migrationPublishableKey();
  const stripe = getMigrationStripe();
  // The legacy key only needs checkout and refund permissions. An independently
  // verified account ID preserves the distinct-account check without expanding it.
  const legacyId = process.env.STRIPE_LEGACY_ACCOUNT_ID;
  if (legacyId && !/^acct_[a-zA-Z0-9]+$/.test(legacyId)) {
    throw new Error('Legacy Stripe account configuration is invalid.');
  }
  verifiedAccount ||= Promise.all([
    stripe.accounts.retrieve(),
    legacyId ? Promise.resolve(legacyId) : getStripe().accounts.retrieve().then(legacy => legacy.id),
  ]).then(([account, oldAccountId]) => {
    if (account.id === oldAccountId || account.id !== process.env.STRIPE_MIGRATION_ACCOUNT_ID || account.charges_enabled !== true || account.payouts_enabled !== true) {
      throw new Error('Migration Stripe account does not match the expected active account.');
    }
  }).catch(error => { verifiedAccount = null; throw error; });
  await verifiedAccount;
  return { stripe, account: 'migration', publishableKey };
}

// Don't retry a mutation on another account. Resolve against the old account
// first and only use the new account when Stripe explicitly says it's missing.
export function isStripeMissing(error) {
  return error?.type === 'StripeInvalidRequestError' && error?.statusCode === 404 && error?.code === 'resource_missing';
}
export async function retrieveAcrossStripeAccounts(read) {
  const legacy = getStripe();
  try { return { result: await read(legacy), stripe: legacy, account: 'legacy' }; }
  catch (error) {
    if (!isStripeMissing(error) || !process.env.STRIPE_MIGRATION_SECRET_KEY) throw error;
    const stripe = getMigrationStripe();
    return { result: await read(stripe), stripe, account: 'migration' };
  }
}

export function verifyStripeCheckoutEvent(payload, signature) {
  const webhooks = getStripe().webhooks;
  try {
    return { event: webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET), account: 'legacy' };
  } catch (error) {
    const secret = process.env.STRIPE_MIGRATION_WEBHOOK_SECRET;
    if (!secret || secret === process.env.STRIPE_WEBHOOK_SECRET) throw error;
    return { event: webhooks.constructEvent(payload, signature, secret), account: 'migration' };
  }
}
