// A public code shared by manual validation and every server payment quote.
// Automatic checkout application is reversible without retiring the code.
export const JINGLE15 = Object.freeze({ code: 'JINGLE15', type: 'percent', value: 15 });

export function discountSavings(discount, subtotal) {
  if (!discount || !Number.isFinite(subtotal) || subtotal <= 0) return 0;
  const value = Number(discount.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const cents = Math.round(subtotal * 100);
  return Math.min(cents, discount.type === 'percent'
    ? Math.round(cents * value / 100) : Math.round(value * 100)) / 100;
}

export function chooseCheckoutDiscount(current, automatic, subtotal) {
  // Keep the shopper's existing code on a tie, e.g. a private recovery
  // offer, so its use and attribution aren't silently changed.
  return discountSavings(automatic, subtotal) > discountSavings(current, subtotal) ? automatic : current;
}
