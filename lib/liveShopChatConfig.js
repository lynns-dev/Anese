export const shopChat = {
  brand: 'Anese', id: 'anese', color: '#873b36',
  welcome: 'Hi! I’m the Anese shopping assistant. Want help choosing a scrub, mask, or a simple two-step routine?',
  checkoutHello: 'Hi! I’m the Anese shopping assistant. Have a quick product or shipping question?',
  starters: ['Scrub or mask?', 'How do I use the Booty Duo?', 'Shipping'],
  recommendations: [['Booty Duo','booty-duo'],['That Booty Tho.','that-booty-tho'],['Down with the Thickness.','down-with-the-thickness']],
  rules: [
    [/booty duo|scrub.*mask|mask.*scrub|routine|layer|first/, 'Start with That Booty Tho., the walnut scrub, and rinse it off. Follow with Down with the Thickness., the pink collagen mask. The Booty Duo includes both.'],
    [/scrub|walnut|texture|exfolia|butt acne|booty acne|bumps|rough/, 'That Booty Tho. is our walnut-grain body scrub for rough-feeling texture. For actual acne, broken skin, or irritation, the shop team can point you to ingredient information without guessing at a treatment.'],
    [/mask|collagen|thickness/, 'Down with the Thickness. is a creamy pink collagen body mask. Use it on its own or after rinsing off the scrub.'],
    [/pick|recommend|product|gift/, 'That Booty Tho. is the exfoliating step; Down with the Thickness. is the creamy mask step. The Booty Duo is the easiest way to try both.'],
  ],
};
export function answerFor(text) {
  if (/human|real person|talk to (a|the) person|talk to (the )?(team|someone)|tracking|charged|payment failed|wrong item|cancel|lost|missing|refund|my order|damaged|allerg|pregnan|medical|rash|unsafe|broke out/i.test(text)) return null;
  if (/discount|coupon|promo|free gift|free sample|freebie|% off/i.test(text)) {
    return { text: 'I can’t add an offer from chat. Any offer that applies will show in your cart or at checkout.', links: [] };
  }
  if (/shipping|delivery|arrive|deliver|how long|returns|exchange/i.test(text)) {
    return /returns|exchange/i.test(text)
      ? { text: 'The return policy explains what’s eligible and how to start a return.', links: [{ label: 'Return policy', href: '/returns' }] }
      : { text: 'Checkout shows the shipping options for your destination. For processing and delivery details, here’s the shipping page.', links: [{ label: 'Shipping details', href: '/shipping' }] };
  }
  const rule = shopChat.rules.find(([pattern]) => pattern.test(text.toLowerCase()));
  if (!rule) return null;
  return { text: rule[1], links: shopChat.recommendations.map(([label, slug]) => ({ label, href: '/product/' + slug })) };
}
