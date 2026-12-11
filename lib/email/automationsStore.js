import { randomUUID } from 'crypto';
// Automation flow definitions, stored in the same KV store as everything
// else. Key: email_automations -> JSON array. Seeded on first read the
// same way discountsStore.js seeds its default codes. Per-subscriber
// progress through a flow lives on the subscriber record
// (subscribersStore.updateAutomationState), not here — this store only
// holds the editable flow definitions.
//
// Step content is stored as `html` — raw HTML pasted directly, same as
// campaigns (lib/emailBlocks.js's renderEmailHtml) — so every automation
// email still gets the account's logo, footer, and font from
// lib/settingsStore.js applied automatically at send time
// (pages/api/cron/email-automations.js), and each step is editable from /admin/email
// as a plain HTML textarea, same as the campaign composer. Button/image
// The starter flows below are this store's own (lib/email/brand.js);
// the veil-ecommerce repo seeds its own.

import { repairFlows } from './brandRepair';

const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const KEY = 'email_automations';

// Small helpers so the seed HTML below reads as plain content instead of
// markup boilerplate — styled to ANESE's brand ink (lib/theme.js).
//
// Every starter flow ships switched OFF: the copy below is a starting
// point, not reviewed marketing, and no discount codes are included since
// none are known for this store. Review each step in admin → Email →
// Automations, add any offer you want, then switch the flow on.
const INK = '#2E2620';
const SOFT = '#8A7F76';
const BLUSH = '#FBD9E4';
const SITE = 'https://aneseskin.com';
// Headlines in the site's light-italic serif (lib/theme.js S.h2); body
// text inherits Inter from lib/email/emailBlocks.js's content cell.
const SERIF = "'Source Serif 4', Georgia, 'Times New Roman', serif";
const eyebrow = (text, align = 'left') => `<p style="margin:0 0 10px;font-size:11px;letter-spacing:0.25em;text-transform:uppercase;color:${SOFT};text-align:${align};">${text}</p>`;
const heading = (text, align = 'left') => `<p style="margin:0 0 16px;font-family:${SERIF};font-size:32px;line-height:1.15;letter-spacing:-0.01em;color:${INK};font-weight:300;font-style:italic;text-align:${align};">${text}</p>`;
const p = (text, align = 'left') => `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:${INK};text-align:${align};">${text}</p>`;
const button = (label, url = '') => `<div style="text-align:center;margin:28px 0;"><a href="${url}" style="background:#1C1B1A;color:#FFFFFF;font-size:13px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;text-decoration:none;padding:18px 40px;display:inline-block;">${label}</a></div>`;
// Small reassurance line under a checkout button — the site's own
// Free Shipping / 30-day guarantee banner.
const perks = () => `<p style="margin:0 0 8px;font-size:12px;letter-spacing:0.06em;color:${INK};text-align:center;"><span style="background:${BLUSH};padding:6px 12px;display:inline-block;">Free shipping over $50 &nbsp;&middot;&nbsp; 30-day money-back guarantee</span></p>`;
const code = (text) => `<div style="text-align:center;margin:20px 0;"><span style="display:inline-block;border:1px solid ${INK};padding:10px 24px;font-size:13px;letter-spacing:0.15em;text-transform:uppercase;color:${INK};">${text}</span></div>`;
// Inbox preview line — hidden in the email body itself.
const preheader = (text) => `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${text}</div>`;
const image = (alt, url = '') => `<img src="${url}" alt="${alt}" style="width:100%;display:block;border:0;margin:0 0 20px;" />`;

const SEED_AUTOMATIONS = [
  {
    id: 'welcome_series',
    name: 'Welcome series',
    trigger: 'confirmed',
    enabled: false,
    steps: [
      {
        delayDays: 0,
        subject: 'Welcome to ANESE — your 15% off is inside',
        html: eyebrow('Welcome to ANESE')
          + heading("You're in. Here's 15% off.")
          + image('That Booty Tho.', `${SITE}/images/anese-product-4oz-v3.jpg`)
          + p("Thanks for joining. Use this code at checkout for 15% off your first order. You'll also be first to hear about new drops, restocks and the routines our customers swear by.")
          + code('WELCOME15')
          + button('Shop ANESE', `${SITE}/shop`),
      },
      {
        delayDays: 3,
        subject: 'The routine everyone asks about',
        html: eyebrow('The ritual')
          + heading('Smooth skin, start to finish.')
          + image('ANESE', `${SITE}/images/anese-lifestyle-hero.png`)
          + p('Our scrubs and creams are made to work together — exfoliate, then lock in moisture. Here is where most people start.')
          + button('See the routine', `${SITE}/shop`),
      },
    ],
  },
  {
    id: 'sunset_winback',
    name: 'Sunset / win-back',
    trigger: 'inactive',
    enabled: false,
    steps: [
      {
        delayDays: 90,
        subject: 'Still want to hear from us?',
        html: eyebrow('Checking in')
          + heading("It's been a while.")
          + p("We only want to be in inboxes that want us there. If you'd still like our emails, just tap below — otherwise we'll stop sending them.")
          + button('Yes, keep me updated', `${SITE}/shop`),
      },
      // Suppress step, not a send — pages/api/cron/email-automations.js
      // treats a falsy subject as "suppress this subscriber".
      { delayDays: 180, subject: null, html: null },
    ],
  },
  {
    id: 'abandoned_checkout',
    name: 'Abandoned checkout',
    trigger: 'checkout_started',
    enabled: false,
    // {{CART_ITEMS}} is replaced per recipient with the products they left
    // in checkout — image, name, size, quantity and price
    // (lib/email/emailBlocks.js renderCartItemsHtml).
    steps: [
      {
        delayHours: 0.5,
        subject: 'You left something behind',
        html: eyebrow('Your bag is saved', 'center')
          + heading('Still thinking it over?', 'center')
          + p("We saved your bag exactly how you left it. Here's what's waiting for you:", 'center')
          + '{{CART_ITEMS}}'
          + button('Complete my order', `${SITE}/checkout`)
          + perks(),
      },
      {
        delayHours: 24,
        subject: 'Take 15% off when you finish checkout',
        html: preheader('Enter ANESE15 at checkout to take 15% off your order.')
          + heading('Your order is 15% off with ANESE15.', 'center')
          + p('Enter <strong>ANESE15</strong> at checkout to take 15% off your order.', 'center')
          + button('Return to checkout', 'https://www.anese.co/checkout')
          + '{{CART_ITEMS}}'
          + p('Need help finishing your order? Reply to this email.', 'center'),
      },
      {
        delayHours: 48,
        subject: 'Need help finishing your Anese order?',
        html: preheader('Reply if you have a question about shipping, payment, or your order.')
          + heading('Any last questions?')
          + p('If shipping, payment, or a product question is holding you up, reply here and we can help.')
          + button('Return to checkout', 'https://www.anese.co/checkout')
          + '{{CART_ITEMS}}',
      },
    ],
  },
  {
    id: 'add_to_cart',
    name: 'Add to cart',
    trigger: 'cart_updated',
    enabled: false,
    // The Email Specialist's approved draft (Nov 2026 team board). Fires
    // for a known shopper's cart (lib/useCart.js → pages/api/email/cart-activity.js);
    // {{PRODUCT_NAME}} is the first item in it (lib/email/automationSend.js).
    steps: [
      {
        delayHours: 3,
        subject: 'Scrub or mask? Here’s what each one does',
        html: preheader('A quick guide to the two steps in your Booty Duo.')
          + heading('Scrub first. Mask second.')
          + p('<strong>That Booty Tho.</strong> is the walnut scrub. Gently massage it onto damp skin to buff away dead skin, then rinse.')
          + p('<strong>Down with the Thickness.</strong> is the pink collagen mask. Smooth it on after rinsing for softer-feeling skin.')
          + '{{CART_ITEMS}}'
          + button('Return to my bag', 'https://www.anese.co/checkout')
          + p('Questions about the routine? Reply here. A real person answers.'),
      },
      {
        delayHours: 24,
        subject: 'The Booty Duo routine, step by step',
        html: preheader('Start with the walnut scrub, then follow with the pink mask.')
          + heading('Scrub. Rinse. Mask.')
          + p('On damp skin, use a little That Booty Tho. and massage gently. Rinse, then smooth on Down with the Thickness.')
          + button('Return to checkout', 'https://www.anese.co/checkout')
          + '{{CART_ITEMS}}',
      },
      {
        delayHours: 48,
        subject: 'Do you need the scrub, the mask, or both?',
        html: preheader('Choose the step that fits your shower routine.')
          + heading('Make the routine yours.')
          + p('Choose the walnut scrub to buff away dead skin, the pink mask for softer-feeling skin, or the Duo if you want both steps.')
          + button('Return to checkout', 'https://www.anese.co/checkout')
          + '{{CART_ITEMS}}',
      },
    ],
  },
  {
    id: 'order_received',
    name: 'Order received',
    trigger: 'order_placed',
    enabled: false,
    // Not a receipt — the order confirmation email (lib/email/orderHooks.js)
    // covers that. This is a later check-in and review nudge.
    steps: [
      {
        delayHours: 120,
        subject: "How's everything going?",
        html: eyebrow("We'd love to know")
          + heading("How's everything going?")
          + p("Your order should have arrived by now — we'd love to hear what you think.")
          + button('Leave a review', `${SITE}/product/that-booty-tho`),
      },
    ],
  },
];

const RECOVERY_FLOWS = new Set(['add_to_cart', 'abandoned_checkout']);

// Install the approved sequence once. Keep step metadata and any later admin edits.
function applyDecemberRecovery(flows) {
  const startedAt = Date.now();
  let changed = false;
  const updated = flows.map((flow) => {
    if (!RECOVERY_FLOWS.has(flow.id) || flow.recoveryStartedAt) return flow;
    const seed = SEED_AUTOMATIONS.find((item) => item.id === flow.id);
    const steps = seed.steps.map((step, i) => {
      const saved = flow.steps?.[i];
      if (flow.id === 'abandoned_checkout' && i === 0 && saved) {
        return { ...saved, delayHours: step.delayHours };
      }
      return { ...saved, ...step, ...(saved?.abTest?.enabled ? { abTest: { ...saved.abTest, enabled: false } } : {}) };
    });
    changed = true;
    return { ...flow, steps, enabled: true, recoveryStartedAt: startedAt };
  });
  return { flows: updated, changed };
}

function assertConfigured() {
  if (!KV_URL || !KV_TOKEN) {
    throw new Error('KV_REST_API_URL / KV_REST_API_TOKEN are not set.');
  }
}

async function saveAutomations(automations) {
  assertConfigured();
  const res = await fetch(`${KV_URL}/set/${KEY}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
    body: JSON.stringify(automations),
  });
  if (!res.ok) throw new Error('Failed to save automations.');
}

export async function getAutomations() {
  assertConfigured();
  const res = await fetch(`${KV_URL}/get/${KEY}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
  const data = await res.json();
  if (!data.result) {
    const { flows } = applyDecemberRecovery(SEED_AUTOMATIONS);
    await saveAutomations(flows);
    return flows;
  }

  // Backfills any flow introduced after this account's automations were
  // first seeded (e.g. add_to_cart/order_received added later) — an
  // existing deployment picks up new flow types without losing any
  // edits made to the ones it already has.
  // Flows carrying the other store's branding (copied in by the old email
  // app import) get this store's own starter copy back — lib/email/brandRepair.js.
  const { flows: repairedFlows, changed: repaired } = repairFlows(JSON.parse(data.result), SEED_AUTOMATIONS);
  const { flows: existing, changed: upgraded } = applyDecemberRecovery(repairedFlows);
  const missing = SEED_AUTOMATIONS.filter((seed) => !existing.some((a) => a.id === seed.id));
  if (missing.length === 0 && !repaired && !upgraded) return existing;
  const { flows: merged } = applyDecemberRecovery([...existing, ...missing]);
  await saveAutomations(merged);
  return merged;
}

export async function getAutomation(id) {
  const automations = await getAutomations();
  return automations.find((a) => a.id === id) || null;
}

export async function updateAutomation(id, patch) {
  const automations = await getAutomations();
  const idx = automations.findIndex((a) => a.id === id);
  if (idx === -1) throw new Error('Automation not found.');
  automations[idx] = { ...automations[idx], ...patch };
  await saveAutomations(automations);
  return automations[idx];
}

// getAutomations() only ever writes SEED_AUTOMATIONS content to KV once
// (an empty store, or a brand-new flow id added after this account was
// first set up) — a content OR timing edit to an *existing* flow's steps
// in this file never reaches an already-provisioned live store on its
// own. This is the explicit action that pushes it: overwrites each
// step's subject/html/delayDays/delayHours with the current seed values,
// matched by index, while leaving enabled, trigger, linkTargets, and
// stats untouched.
export async function syncAutomationDesign() {
  const automations = await getAutomations();
  const updated = automations.map((flow) => {
    const seed = SEED_AUTOMATIONS.find((s) => s.id === flow.id);
    if (!seed) return flow;
    const steps = flow.steps.map((step, i) => {
      const seedStep = seed.steps[i];
      if (!seedStep) return step;
      const timing = {};
      if (seedStep.delayDays !== undefined) timing.delayDays = seedStep.delayDays;
      if (seedStep.delayHours !== undefined) timing.delayHours = seedStep.delayHours;
      return { ...step, subject: seedStep.subject, html: seedStep.html, ...timing };
    });
    return { ...flow, steps };
  });
  await saveAutomations(updated);
  return updated;
}

// Send/click tracking for automation steps — mirrors campaignsStore.js's
// linkTargets/stats/send-log/click-log pattern so automation emails get
// the same click-tracking and conversion-analysis treatment campaigns
// already have (lib/automationSend.js, pages/api/email/click.js). Keyed
// by flowId + stepIndex rather than a single id, since a flow has
// multiple steps that each need their own independent link targets and
// stats — a click on step 0 shouldn't count toward step 1's numbers.

export async function updateStepLinkTargets(flowId, stepIndex, linkTargets, testId = null) {
  const automations = await getAutomations();
  const idx = automations.findIndex((a) => a.id === flowId);
  if (idx === -1) return null;
  const steps = automations[idx].steps.map((s, i) => {
    if (i !== stepIndex) return s;
    if (!testId) return { ...s, linkTargets };
    const kept = Object.entries(s.abLinkTargets || {}).filter(([id]) => id !== testId).slice(-4);
    return { ...s, abLinkTargets: Object.fromEntries([...kept, [testId, linkTargets]]) };
  });
  automations[idx] = { ...automations[idx], steps };
  await saveAutomations(automations);
  return automations[idx];
}

// Legacy counters (step.stats) from before lib/email/flowStats.js — kept
// read-only so old numbers still show; nothing writes them any more.

// Admin "Save changes": only the editable content comes from the browser.
// Server-owned fields (stats, linkTargets, abLinkTargets, abHistory, the
// running test's id/start) are kept from the stored copy — the page's copy
// can be hours old, and posting it back is what used to wipe click counts.
const EDITABLE_STEP_FIELDS = ['subject', 'html', 'delayDays', 'delayHours', 'skipIfOrdered'];

export async function updateStepContent(flowId, clientSteps) {
  const automations = await getAutomations();
  const idx = automations.findIndex((a) => a.id === flowId);
  if (idx === -1) throw new Error('Automation not found.');
  if (!Array.isArray(clientSteps)) throw new Error('steps must be an array.');
  const current = automations[idx].steps;
  const steps = current.map((stored, i) => {
    const incoming = clientSteps[i];
    if (!incoming) return stored;
    const next = { ...stored };
    for (const f of EDITABLE_STEP_FIELDS) if (incoming[f] !== undefined) next[f] = incoming[f];
    if (incoming.abTest && stored.abTest) {
      next.abTest = { ...stored.abTest, subject: String(incoming.abTest.subject ?? stored.abTest.subject ?? ''), html: String(incoming.abTest.html ?? stored.abTest.html ?? '') };
    }
    return next;
  });
  automations[idx] = { ...automations[idx], steps };
  await saveAutomations(automations);
  return automations[idx];
}

// A/B test lifecycle for one step.
//  start: begins a new test (fresh testId, so its numbers start at zero).
//  end:   stops it; winner 'b' copies B's subject/html into the step so
//         everyone gets it from now on, winner 'a' keeps the original.
//         The result is kept in abHistory.
export async function setStepAbTest(flowId, stepIndex, action, { subject = '', html = '', winner = null, results = null } = {}) {
  const automations = await getAutomations();
  const idx = automations.findIndex((a) => a.id === flowId);
  if (idx === -1) throw new Error('Automation not found.');
  const step = automations[idx].steps[stepIndex];
  if (!step || !step.subject) throw new Error('That step can\'t be A/B tested.');

  let next;
  if (action === 'start') {
    if (step.abTest?.enabled) throw new Error('A test is already running on this step.');
    if (!String(subject).trim() && !String(html).trim()) throw new Error('Give variant B a different subject line or different HTML.');
    next = { ...step, abTest: { enabled: true, testId: randomUUID().slice(0, 8), subject: String(subject), html: String(html), startedAt: Date.now() } };
  } else if (action === 'end') {
    if (!step.abTest?.enabled) throw new Error('No test is running on this step.');
    if (winner !== 'a' && winner !== 'b') throw new Error('Pick a winner: a or b.');
    const t = step.abTest;
    const record = { testId: t.testId, startedAt: t.startedAt, endedAt: Date.now(), winner, subjectA: step.subject, subjectB: t.subject || step.subject, results };
    next = { ...step, abTest: null, abHistory: [...(step.abHistory || []), record].slice(-10) };
    if (winner === 'b') {
      if ((t.subject || '').trim()) next.subject = t.subject;
      // linkTargets is left alone: emails A already sent still resolve
      // against it until the next send rewrites it; B's emails resolve
      // through abLinkTargets[testId].
      if ((t.html || '').trim()) next.html = t.html;
    }
  } else {
    throw new Error('Unknown A/B action.');
  }

  const steps = automations[idx].steps.map((s, i) => (i === stepIndex ? next : s));
  automations[idx] = { ...automations[idx], steps };
  await saveAutomations(automations);
  return automations[idx];
}

export async function logAutomationSend(flowId, stepIndex, entries) {
  assertConfigured();
  const key = `automation_sends:${flowId}:${stepIndex}`;
  const existing = await getAutomationSendLog(flowId, stepIndex);
  const updated = [...existing, ...entries];
  const res = await fetch(`${KV_URL}/set/${key}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
    body: JSON.stringify(updated),
  });
  if (!res.ok) throw new Error('Failed to log automation send.');
}

export async function getAutomationSendLog(flowId, stepIndex) {
  assertConfigured();
  const res = await fetch(`${KV_URL}/get/automation_sends:${flowId}:${stepIndex}`, {
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
  });
  const data = await res.json();
  return data.result ? JSON.parse(data.result) : [];
}

export async function findAutomationSend(flowId, stepIndex, sendId) {
  const log = await getAutomationSendLog(flowId, stepIndex);
  return log.find((s) => s.sendId === sendId) || null;
}

export async function logAutomationClick(flowId, stepIndex, entry) {
  assertConfigured();
  const key = `automation_clicks:${flowId}:${stepIndex}`;
  const existing = await getAutomationClickLog(flowId, stepIndex);
  const updated = [...existing, entry];
  const res = await fetch(`${KV_URL}/set/${key}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
    body: JSON.stringify(updated),
  });
  if (!res.ok) throw new Error('Failed to log automation click.');
}

export async function getAutomationClickLog(flowId, stepIndex) {
  assertConfigured();
  const res = await fetch(`${KV_URL}/get/automation_clicks:${flowId}:${stepIndex}`, {
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
  });
  const data = await res.json();
  return data.result ? JSON.parse(data.result) : [];
}
