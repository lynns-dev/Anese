const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('next/dist/build/swc');

// Exercise the actual popup component with lightweight mocked React hooks.
// No browser signup or payment request is made.
const source = fs.readFileSync('components/SignupPopup.jsx', 'utf8');
const { code } = transformSync(source, {
  filename: 'components/SignupPopup.jsx',
  jsc: { parser: { syntax: 'ecmascript', jsx: true }, transform: { react: { runtime: 'classic' } } },
  module: { type: 'commonjs' },
});
let open = true, effects = [], timer, saleActive = true;
const storageWrites = [];
const mockReact = {
  useState: () => [open, value => { open = value; }],
  useEffect: effect => effects.push(effect),
  createElement: (tag, props, ...children) => ({tag, props, children}),
};
const exportsObject = {};
const noop = () => {};
const context = vm.createContext({
  exports: exportsObject,
  require(specifier) {
    if (specifier === 'react') return mockReact;
    if (specifier === 'next/link' || specifier === './SignupCode') return noop;
    if (specifier === '../lib/theme') return { T: {} };
    if (specifier === '../lib/newYearBogo') return {isBogoLive: () => saleActive};
    if (specifier === '../lib/useSignup') return { SIGNED_UP_KEY: 'signed-up', useSignup: () => ({
      email: '', phone: '', submitting: false, done: null, error: null,
      setEmail: noop, setPhone: noop, submit: noop,
    })};
    throw new Error('Unexpected dependency: ' + specifier);
  },
  window: { localStorage: { getItem: () => null, setItem: (...args) => storageWrites.push(args) } },
  document: { addEventListener: noop, removeEventListener: noop },
  setTimeout: fn => { timer = fn; return 1; }, clearTimeout: noop,
});
vm.runInContext(code, context);
const Popup = exportsObject.default;
const render = enabled => { effects = []; return Popup({enabled}); };

// A dialog already open on a storefront must disappear immediately when the
// current route switches to checkout, before React flushes effects.
assert.equal(render(false), null);
assert.equal(open, true);
for (const effect of effects) effect();
assert.equal(open, false);
assert.deepEqual(storageWrites, [], 'navigation must not dismiss or sign up a visitor');

// Returning to an eligible route gives the original popup behavior back.
assert.equal(render(true), null);
for (const effect of effects) effect();
assert.equal(typeof timer, 'function');
timer();
assert.equal(open, true);
let markup = JSON.stringify(render(true));
assert.match(markup, /reveal your 15% off code/);
assert.match(markup, /Discount codes cannot be combined with the automatic New Year BOGO offer/);
saleActive = false;
markup = JSON.stringify(render(true));
assert.match(markup, /reveal your 15% off code/);
assert.doesNotMatch(markup, /Discount codes cannot be combined/);
console.log('PASS signup popup immediate route-disable, no dismissal, normal re-entry, and sale-only nonstacking disclosure.');
