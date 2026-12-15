import { PRODUCTS } from '../lib/products';

// Use the storefront URL intended for the new Merchant Center website claim.
// These are the normal product pages, not the ads-only discounted landing page.
const SHOP = 'https://www.anese.co';
const TITLES = {
  'that-booty-tho': 'That Booty Tho. Walnut Body Scrub',
  'hold-my-drink': 'Hold my Drink. Coconut Body Scrub',
  'cream-dream-set': 'Cream Dream Set Cocoa Butter Body Cream',
  'down-with-the-thickness': 'Down with the Thickness. Collagen Body Mask',
  'booty-duo': 'Booty Duo Walnut Body Scrub and Collagen Body Mask',
  'booty-glaze': 'Booty Glaze Body Serum',
  'glazed-set': 'The Glazed Set Body Serum and Walnut Body Scrub',
};
const DESCRIPTIONS = {
  'that-booty-tho': 'Anese walnut grain exfoliating body scrub with shea, jojoba and rosehip oils, designed for use on the body.',
  'hold-my-drink': 'Anese coconut body rub with sugar and botanicals to gently exfoliate the body.',
  'cream-dream-set': 'Anese whipped body cream with cocoa butter and coconut oil.',
  'down-with-the-thickness': 'Anese pink collagen body mask for your butt, thighs and hips. Use on its own or after exfoliating.',
  'booty-duo': 'Anese two-product body care set with That Booty Tho. walnut body scrub and Down with the Thickness. pink collagen body mask.',
  'booty-glaze': 'Anese lightweight body serum to use on its own or after exfoliating.',
  'glazed-set': 'Anese body care set with Booty Glaze body serum and That Booty Tho. walnut body scrub.',
};
const escapeXml = (value) => String(value).replace(/[&<>"']/g,
  (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
const element = (name, value) => '<g:' + name + '>' + escapeXml(value) + '</g:' + name + '>';
export function buildShoppingFeed() {
  const items = PRODUCTS.filter((p) => Object.hasOwn(TITLES, p.id) && Number.isFinite(p.price) &&
      p.price > 0 && /^\/images\/[^?#]+\.(?:jpe?g|png|webp)$/i.test(p.images?.[0]))
    .map((p) => '<item>' + [
      element('id', p.id),
      element('title', 'Anese ' + TITLES[p.id]),
      element('description', DESCRIPTIONS[p.id]),
      element('link', SHOP + '/product/' + p.id),
      element('image_link', SHOP + p.images[0]),
      // Current public catalog is purchasable and does not expose inventory counts.
      element('availability', p.outOfStock === true ? 'out_of_stock' : 'in_stock'),
      element('price', p.price.toFixed(2) + ' USD'),
      element('condition', 'new'),
      element('brand', 'Anese'),
    ].join('') + '</item>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>' +
    '<title>ANESE product catalog</title><link>' + SHOP + '</link>' +
    '<description>Current Anese body care products sold online in the United States.</description>' +
    items.join('\n') + '</channel></rss>';
}
export default function GoogleShoppingFeed() { return null; }
export async function getServerSideProps({ res }) {
  res.setHeader('Content-Type', 'application/xml; charset=UTF-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=300');
  res.end(buildShoppingFeed());
  return { props: {} };
}
curl: (7) Failed to connect to localhost port 3887 after 0 ms: Could not connect to server
Traceback (most recent call last):
  File "<string>", line 1, in <module>
  File "/opt/codex/runtimes/codex-primary-runtime/dependencies/python/lib/python3.12/xml/etree/ElementTree.py", line 1336, in XML
    return parser.close()
           ^^^^^^^^^^^^^^
xml.etree.ElementTree.ParseError: no element found: line 1, column 0
