// Public endpoint checkout calls to validate a discount code. Deliberately
// doesn't expose the full code list (unlike a plain GET-all would) — only
// confirms whether the specific submitted code is valid.

import { bogoDiscountCents, BOGO_BLOCKED, BOGO_CODE } from '../../lib/newYearBogo';
import { getDiscounts } from '../../lib/discountsStore';
import { findPromo } from '../../lib/promos';
import { checkoutFallbackForInput } from '../../lib/checkoutFallbackDiscount';
import { findUniqueDiscount } from '../../lib/uniqueDiscounts';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ valid: false });
  }

  if (bogoDiscountCents(req.body?.cart) || code.trim().toUpperCase() === BOGO_CODE) {
    return res.status(200).json({ valid: false, blocked: true, message: BOGO_BLOCKED });
  }
  try {
    // Running time-boxed promos (lib/promos.js) win over the admin list.
    const promo = findPromo(code);
    if (promo) return res.status(200).json({ valid: true, code: promo.code, type: promo.type, value: promo.value });

    const discounts = await getDiscounts();
    // Falls back to the one-off per-subscriber codes the abandoned-checkout
    // email hands out (lib/uniqueDiscounts.js).
    const match = discounts.find((d) => d.code.toLowerCase() === code.trim().toLowerCase())
      || await findUniqueDiscount(code);
    if (!match && req.body.checkoutFallback === true && process.env.ANESE_CHECKOUT_FALLBACK !== 'false') {
      return res.status(200).json({ valid: true, ...checkoutFallbackForInput(code) });
    }
    if (!match) return res.status(200).json({ valid: false });
    return res.status(200).json({ valid: true, code: match.code, type: match.type, value: match.value });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
