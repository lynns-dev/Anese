import {browserAdsGrant,safeAdsContents} from '../lib/metaStorefront';
import OnePageCheckout from '../components/OnePageCheckout';
import StripeCheckoutButton from '../components/StripeCheckoutButton';
import DeferredStripePayment from '../components/DeferredStripePayment';
import ExpressStripeCheckout from '../components/ExpressStripeCheckout';
import CheckoutDiscount from '../components/CheckoutDiscount';
import PayOrderRecap from '../components/PayOrderRecap';
import { paymentFetch } from '../lib/paymentFetch';
import ShopPayWallet from '../components/ShopPayWallet';
import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ProductVisual from '../components/ProductVisual';
import AddressFields, { US_STATES } from '../components/AddressFields';
import { isPuertoRicoAddress, puertoRicoShippingAddressError } from '../lib/puertoRicoShipping';
import { useCart } from '../lib/useCart';
import { BOOTY_DUO_AD_OFFER, FREE_GIFT, getCheckoutProductById } from '../lib/products';
import { checkoutDiscountLabel, findCheckoutFallbackDiscount } from '../lib/checkoutFallbackDiscount';
import { discountSavings } from '../lib/checkoutAutoDiscount';
import {
  createSquareCard, tokenizeSquareCard,
  createApplePayButton, createGooglePayButton, tokenizeWallet, tokenizeWalletWithContact,
} from '../lib/squareClient';
import { fbTrack, generateEventId, refreshPixelIdentity } from '../lib/fbPixel';
import { captureCheckoutEmail } from '../lib/emailPlatform';
import { firstTimeToday, cartSignature } from '../lib/funnelTracking';
import { getStoredAttribution } from '../lib/attribution';
import { getSessionId } from '../lib/session';
import { loadCheckoutProgress, saveCheckoutProgress, clearCheckoutProgress } from '../lib/checkoutProgress';
import { setCheckoutStep } from '../lib/checkoutStage';
import { getIdentity, rememberIdentity, clearIdentity, normalizeEmail } from '../lib/identity';
import { T, S } from '../lib/theme';
import { trackCart } from '../lib/cartTracking';
import { renderAmazonPayButton } from '../lib/amazonPayClient';
import TopBanner from '../components/TopBanner';
import { shippingFor } from '../lib/shipping';

// Live checkout — charges through Square. QuickBooks Payments is kept as a
// backup at pages/checkout-qb.jsx (a stable, unlinked URL) in case Square
// ever needs to be rotated out again — swap which file lives here the same
// way this page was moved into it. Keep the two pages' non-payment sections
// in sync by hand when either one changes.
//
// A 2-step flow (Shipping -> Payment), modeled on Apple's own checkout
// (large touch-friendly fields/buttons) rather than the old single
// long-scroll form — brand colors/fonts stay ANESE's own, not Apple's blue.
// Payment is the final step: its submit button ("Place your order") tokenizes
// and charges the card directly rather than advancing to a separate review
// step. Each step is real, native <form> validation (required/type="email"
// on visible fields only — a step's inputs aren't in the DOM at all while
// another step is active, so the browser only ever validates what's
// currently on screen).
//
// No visible step indicator ("1 Shipping — 2 Payment" dots) any more — Step
// 1's own submit and Step 2's Back button are the only way to move between
// them. An itemized order-items panel (cart + discount code + totals) sits
// at the top of the form column on both steps instead, so a shopper never
// loses sight of what they're buying while filling in the form beneath it.
//
// Billing address is always the shipping address entered in Step 1 — no
// separate billing-address toggle; Step 2 just displays it as a read-only
// recap.

const STRIPE_ONLY = process.env.NEXT_PUBLIC_STRIPE_CHECKOUT_ENABLED === 'true';
const EMPTY_ADDRESS = { name: '', address: '', apt: '', city: '', state: '', zip: '', phone: '' };

// Social proof shown near the order summary — static copy, not pulled from
// lib/reviewsStore.js (those are per-product; these two are checkout-wide).
const FEATURED_REVIEWS = [
  { rating: 5, text: 'Makes your booty so smooth!', author: 'Alexa, Verified Buyer' },
  { rating: 5, text: 'Worth the price. I want all the products now.', author: 'Kelsea Riess, Verified Buyer' },
];

function LockIcon(props) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ShipIcon(props) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M3 7l9-4 9 4-9 4-9-4Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M3 7v10l9 4 9-4V7M12 11v10" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function ReturnIcon(props) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M4 12a8 8 0 1 1 2.34 5.66" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M4 8v4h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LeafIcon(props) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M5 19c9 0 14-5 14-14-9 0-14 5-14 14Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M5 19c0-6 3-9 9-11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon(props) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path d="M4 12.5l5.5 5.5L20 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Itemized cart, discount code entry, and the full price breakdown — shown
// once at the top of the form column on both steps (in the space the old
// Shipping/Payment step indicator used to occupy), so a shopper never
// loses sight of what they're buying while filling in the form beneath it.
function OrderItemsPanel({
  cart, subtotal, discountTotal, codeDiscountAmount, appliedDiscount, shippingCost, addressEntered,
  grandTotal, discountCode, setDiscountCode, discountMessage, setDiscountMessage,
  clearDiscount, handleApplyDiscount, hidePromotion = true, puertoRicoShippingNotice = false,
}) {
  return (
    <div style={reviewCard}>
      <div>
        {cart.map((item) => (
          <div key={item.id} style={summaryItem}>
            <div style={summaryImgWrap}>
              <ProductVisual id={item.id} images={item.images} alt={item.name} width={48} staticImage />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14 }}>{item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}</div>
              <div style={{ fontSize: 12, color: T.soft, marginTop: 2 }}>{item.size}</div>
            </div>
            <div style={{ fontSize: 14 }}>${(item.price * item.quantity).toFixed(2)}</div>
          </div>
        ))}
      </div>

      <CheckoutDiscount hidePromotion={hidePromotion} discountCode={discountCode} setDiscountCode={setDiscountCode} discountMessage={discountMessage} setDiscountMessage={setDiscountMessage} appliedDiscount={appliedDiscount} clearDiscount={clearDiscount} handleApplyDiscount={handleApplyDiscount} />

      <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.line}` }}>
        <div style={summaryRow}>
          <span style={{ color: T.soft }}>Subtotal</span>
          <span>${subtotal.toFixed(2)}</span>
        </div>
        {discountTotal > 0 && (
          <div style={summaryRow}>
            <span style={{ color: T.soft }}>Discount</span>
            <span>−${discountTotal.toFixed(2)}</span>
          </div>
        )}
        {codeDiscountAmount > 0 && (
          <div style={summaryRow}>
            <span style={{ color: T.soft }}>Promo ({checkoutDiscountLabel(appliedDiscount)})</span>
            <span>−${codeDiscountAmount.toFixed(2)}</span>
          </div>
        )}
        <div style={summaryRow}>
          <span style={{ color: T.soft }}>Shipping</span>
          <span>{!addressEntered ? 'Enter address' : (shippingCost === 0 ? 'Free' : `$${shippingCost.toFixed(2)}`)}</span>
        </div>
        {puertoRicoShippingNotice && <p style={{ color: T.soft, fontSize: 13, margin: '8px 0' }}>Allow at least 10 days in transit to Puerto Rico. Mainland delivery estimates and holiday deadlines do not apply.</p>}
        <div style={{ ...summaryRow, borderTop: `1px solid ${T.line}`, paddingTop: 12, marginTop: 8 }}>
          <span style={{ fontFamily: T.sans, fontSize: 18, lineHeight: '24px', fontWeight: 700 }}>Total</span>
          <span style={{ fontFamily: T.sans, fontSize: 20, fontWeight: 700 }}>${grandTotal.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}

// Static list, both shown at once — this sits under the order summary
// sidebar, which is desktop-only (CSS hides the whole sidebar on mobile),
// so no separate visibility handling is needed here.
function FeaturedReviews({ reviews }) {
  return (
    <div style={featuredReviewsWrap}>
      <p style={fieldGroupLabel}>What customers are saying</p>
      {reviews.map((r) => (
        <div key={r.author} style={featuredReviewCard}>
          <div style={{ color: T.ink, fontSize: 13, letterSpacing: '0.05em' }}>
            {'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}
          </div>
          <p style={{ fontSize: 13, color: T.ink, lineHeight: 1.6, margin: '8px 0 0' }}>&ldquo;{r.text}&rdquo;</p>
          <div style={{ fontSize: 12, color: T.soft, marginTop: 8 }}>{r.author}</div>
        </div>
      ))}
    </div>
  );
}

// Mobile-only (visibility handled by the .mobile-reviews-carousel CSS class
// on its wrapper) — cycles one review at a time rather than listing both,
// since there isn't room to show them side by side under a form button.
function ReviewsCarousel({ reviews }) {
  const [index, setIndex] = React.useState(0);
  React.useEffect(() => {
    if (reviews.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % reviews.length), 5000);
    return () => clearInterval(id);
  }, [reviews.length]);
  const r = reviews[index];
  return (
    <div>
      <p style={{ ...fieldGroupLabel, textAlign: 'center' }}>What customers are saying</p>
      <div style={featuredReviewCard}>
        <div style={{ color: T.ink, fontSize: 13, letterSpacing: '0.05em' }}>
          {'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}
        </div>
        <p style={{ fontSize: 13, color: T.ink, lineHeight: 1.6, margin: '8px 0 0' }}>&ldquo;{r.text}&rdquo;</p>
        <div style={{ fontSize: 12, color: T.soft, marginTop: 8 }}>{r.author}</div>
      </div>
      {reviews.length > 1 && (
        <div style={carouselDots}>
          {reviews.map((rev, i) => (
            <span key={rev.author} style={{ ...carouselDot, background: i === index ? T.ink : T.line }} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, total, hydrated, clear, appliedDiscount: cartDiscount, applyDiscount, clearDiscount: clearCartDiscount } = useCart();

  // Loaded once at mount — see lib/checkoutProgress.js. Seeds the step +
  // contact/shipping state below so a refresh mid-checkout resumes instead
  // of starting over.
  const [savedProgress] = React.useState(loadCheckoutProgress);
  const hasBootyDuoOffer = cart.some(item => item.id === BOOTY_DUO_AD_OFFER.id);
  const appliedDiscount = cartDiscount;
  const codeDiscountAmount = discountSavings(appliedDiscount, total);
  const discountedTotal = Math.max(total - codeDiscountAmount, 0);

  // Contact + delivery
  const [email, setEmail] = React.useState(savedProgress?.email ?? '');
  const [newsletter, setNewsletter] = React.useState(false);
  const [shipping, setShipping] = React.useState(savedProgress?.shipping ?? EMPTY_ADDRESS);

  // 2-step flow (Shipping -> Payment) — Step 1's submit and Step 2's Back
  // button are the only ways to move between them now that the old visible
  // step indicator (which also let a shopper jump back by clicking a
  // completed step's label) is gone.
  const [step, setStep] = React.useState(savedProgress?.step ?? 1);

  // Reported to the live-view heartbeat in pages/_app.jsx (via
  // lib/checkoutStage.js) so admin can see which step visitors are stuck
  // on, not just that they're "at checkout" generically. Cleared on
  // unmount so a visitor who navigates away doesn't linger as mid-checkout
  // until their next heartbeat happens to overwrite it.
  React.useEffect(() => {
    setCheckoutStep(step);
    return () => setCheckoutStep(null);
  }, [step]);

  // Cart drop-off report (lib/cartFunnel.js): reaching checkout, and
  // reaching the payment step.
  React.useEffect(() => {
    if (hydrated && cart.length > 0) trackCart(step === 2 ? 'payment_step' : 'checkout_view');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, step]);

  // Payment — Square's Card element renders its own number/expiry/CVC/
  // postal-code fields into #square-card-container; the returned Card
  // instance lives in squareCardRef for tokenize() at submit time.
  // squareReady disables submit until it's actually mounted.
  const squareCardRef = React.useRef(null);
  const [squareReady, setSquareReady] = React.useState(false);
  const [squareError, setSquareError] = React.useState('');

  // Apple Pay / Google Pay tokenize on click against the method instance
  // Square attaches into each container below. (Afterpay/Clearpay was
  // removed — this Square account isn't onboarded for it; see git history
  // if that ever changes.)
  const appleMethodRef = React.useRef(null);
  const googleMethodRef = React.useRef(null);
  const [appleAvailable, setAppleAvailable] = React.useState(false);
  const [googleAvailable, setGoogleAvailable] = React.useState(false);

  // Express checkout — the same two wallets, but shown at the top of
  // Step 1 (before the shopper has typed anything) and built with
  // requestContact so each wallet's own sheet collects name/email/address
  // itself. Separate refs/state/containers from the Step 2 set above since
  // both can be mounted at once (Step 1's express buttons don't unmount
  // until the shopper actually leaves Step 1) and Square's own method
  // instances can't be shared between two differently-configured payment
  // requests.
  const expressAppleMethodRef = React.useRef(null);
  const expressGoogleMethodRef = React.useRef(null);
  const [expressAppleAvailable, setExpressAppleAvailable] = React.useState(false);
  const [expressGoogleAvailable, setExpressGoogleAvailable] = React.useState(false);

  // Discount + UI state
  const [discountCode, setDiscountCode] = React.useState('');
  const [discountMessage, setDiscountMessage] = React.useState('');
  // Mobile-only order summary accordion — collapsed by default so a
  // shopper isn't scrolling past the full itemized breakdown before
  // reaching the form; the desktop sticky sidebar (aside below) always
  // shows it in full regardless of this.
  const [orderSummaryOpen, setOrderSummaryOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [sameBilling, setSameBilling] = React.useState(true);
  const [billing, setBilling] = React.useState(EMPTY_ADDRESS);
  const [stripeReady, setStripeReady] = React.useState(false);
  const [paymentComplete, setPaymentComplete] = React.useState(false);
  const [stripeStartupError, setStripeStartupError] = React.useState(false);
  const [payHelp, setPayHelp] = React.useState(null);
  const [checkingDiscount, setCheckingDiscount] = React.useState(false);
  const checkingDiscountRef = React.useRef(false);
  const validatePaymentRef = React.useRef(null);
  const stripeSubmitRef = React.useRef(null);
  const [error, setError] = React.useState('');
  const clearDiscount = React.useCallback(() => {
    clearCartDiscount();
    setError(current => /discount|promo.*code/i.test(current) ? '' : current);
  }, [clearCartDiscount]);
  React.useEffect(() => {
    if (/discount|promo.*code/i.test(error)) setDiscountMessage(error);
  }, [error]);
  const errorRef = React.useRef(null);
  const formTopRef = React.useRef(null);

  // Mirrors step/email/newsletter/shipping to sessionStorage on
  // every change so a mid-checkout refresh resumes on the same step with
  // the form already filled in, rather than bouncing back to a blank
  // Step 1. Cleared on successful order.
  React.useEffect(() => {
    saveCheckoutProgress({ step, email, newsletter, shipping });
  }, [step, email, newsletter, shipping]);

  // Historical funnel counter (admin's funnel card) — reaching Step 2 for
  // the first time, deduped server-side per session so jumping back and
  // forth doesn't inflate this. Step 1 is already covered by the existing
  // checkout_start ping below.
  React.useEffect(() => {
    if (step !== 2) return;
    fetch('/api/track/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'checkout_payment', sessionId: getSessionId() }),
      keepalive: true,
    }).catch(() => {});
  }, [step]);

  // The error message renders once, near the submit button at the bottom
  // of whichever step is active — scrolled into view on every change so it
  // never goes unnoticed if the shopper was scrolled elsewhere.
  React.useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  // Every step *change* scrolls back to the top of the form — otherwise
  // advancing from a long Step 1 (address fully filled in, scrolled down)
  // to a short Step 2 can leave the shopper staring at empty space below
  // the fold with no visible change. Skipped on the very first render
  // (mountedRef still false) — scrollIntoView'ing formTopRef there was
  // scrolling the freshly-loaded page down past the header, cutting the
  // logo off instead of landing at the very top like a fresh page load
  // should.
  const mountedRef = React.useRef(false);
  React.useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (STRIPE_ONLY) return;
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  React.useEffect(() => {
    if (cartDiscount && !findCheckoutFallbackDiscount(cartDiscount.code)) setDiscountCode(cartDiscount.code);
  }, [cartDiscount]);

  React.useEffect(() => {
    if (hydrated && cart.length === 0) router.replace('/shop');
  }, [hydrated, cart.length, router]);

  React.useEffect(() => {
    if (!hydrated || cart.length === 0) return;
    // Once per distinct cart per device per day (lib/funnelTracking.js),
    // not on every load — the saved cart made each refresh or return visit
    // count as another checkout.
    if (!firstTimeToday(`checkout_start:cart:${cartSignature(cart)}`)) return;
    const eventId = generateEventId();
    fbTrack('InitiateCheckout', {
      content_ids: cart.map((i) => i.id),
      contents: cart.map((i) => ({ id: i.id, quantity: i.quantity })),
      value: total,
      currency: 'USD',
      num_items: cart.reduce((s, i) => s + i.quantity, 0),
    }, eventId);
    fetch('/api/track/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'checkout_start',
        eventId,
        value: total,
        contentIds: cart.map((i) => i.id),
        contents: cart.map((i) => ({ id: i.id, quantity: i.quantity })),
        url: window.location.href,
        sessionId: getSessionId(),
        ...(browserAdsGrant() ? getIdentity() : {}),
      }),
      keepalive: true,
    }).catch(() => {});
    // Evaluated once per page load, not on every cart mutation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Mounts Square's own card-entry form into #square-card-container —
  // gated on step === 2 since that container isn't in the DOM at all until
  // Step 2 renders (a step's inputs are removed entirely, not just hidden),
  // and Square's attach() needs the element to already exist. Re-mounts
  // fresh every time Step 2 is (re-)entered — going back to Step 1 unmounts
  // the container along with the rest of that step's JSX, which would
  // otherwise leave the old Card instance attached to a now-detached node.
  React.useEffect(() => {
    if (STRIPE_ONLY) return;
    if (step !== 2) return;
    let cancelled = false;
    (async () => {
      try {
        const card = await createSquareCard('square-card-container');
        if (cancelled) {
          await card.destroy();
          return;
        }
        squareCardRef.current = card;
        setSquareReady(true);
      } catch (err) {
        console.error('Square card setup failed:', err);
        setSquareError('Payment form failed to load — please refresh and try again.');
      }
    })();
    return () => {
      cancelled = true;
      if (squareCardRef.current) {
        squareCardRef.current.destroy().catch(() => {});
        squareCardRef.current = null;
      }
      setSquareReady(false);
    };
  }, [step]);

  const puertoRico = isPuertoRicoAddress(shipping);
  const shippingAddressError = puertoRicoShippingAddressError(shipping);
  const addressEntered = !shippingAddressError && Boolean(shipping.address.trim() && shipping.city.trim() && shipping.state && shipping.zip.trim());
  // Computed here (rather than down with subtotal/discountTotal below) so
  // it's in scope for the wallet-mount effects right after, which now
  // depend on it — see those effects' comments for why.
  const standardShippingCost = shippingFor(total);
  const shippingCost = addressEntered && cart.length > 0 ? standardShippingCost : 0;
  const grandTotal = discountedTotal + shippingCost;
  // The owner confirmed current active-catalog stock. Do not extend the
  // mainland standard estimate to unsupported routes or stale cart lines.
  const eligibleDelivery = addressEntered && !puertoRico && US_STATES.includes(shipping.state) &&
    !['AK', 'HI'].includes(shipping.state) && /^\d{5}(?:-\d{4})?$/.test(shipping.zip.trim()) &&
    shipping.method == null && cart.length > 0 && cart.every(item => {
      const product = item.id === FREE_GIFT.id ? FREE_GIFT : getCheckoutProductById(item.id);
      return product && !product.archived && !product.soldOut && !product.preorder && product.inStock !== false &&
        Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= (item.id === FREE_GIFT.id ? 1 : 20) &&
        (typeof product.stock !== 'number' || item.quantity <= product.stock);
    });
  const stripeAddressReady = addressEntered && Boolean(shipping.name?.trim()) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const separateBillingReady = [billing.name, billing.address, billing.city, billing.state, billing.zip].every(value => value?.trim());
  const trackedAddressRef = React.useRef(false);
  const stripeStepHeadingRef = React.useRef(null);
  React.useEffect(() => {
    if (STRIPE_ONLY && hydrated) stripeStepHeadingRef.current?.focus();
  }, [step, hydrated]);

  // Mounts Apple Pay / Google Pay as soon as the Square SDK is ready (which
  // only happens on Step 2 — shipping is always already filled in by
  // then). Re-declares its total whenever grandTotal changes (discount
  // applied/removed, shipping threshold crossed): a shopper applying a
  // discount code and then paying with Apple Pay was being shown — and
  // asked to approve via Face/Touch ID — the pre-discount total, because
  // the button had already been created before the code was entered and
  // never refreshed. Whether or not Square's charge itself matched the
  // discounted amount, showing/authorizing the wrong number is the bug;
  // this keeps the wallet's own total honest by recreating it whenever
  // the real total changes, at the cost of the button briefly
  // disappearing and re-rendering on those (infrequent) changes.
  React.useEffect(() => {
    if (STRIPE_ONLY) return;
    if (!squareReady) return;
    let cancelled = false;
    const cleanupFns = [];

    (async () => {
      const amount = latestRef.current.grandTotal;

      const apple = await createApplePayButton(amount);
      if (!cancelled) setAppleAvailable(Boolean(apple));
      if (cancelled) {
        // nothing to destroy — Apple Pay has no attach()'d element
      } else if (apple) {
        appleMethodRef.current = apple;
      }

      const google = await createGooglePayButton(amount, 'google-pay-button');
      if (cancelled) {
        google?.destroy?.().catch(() => {});
      } else if (google) {
        googleMethodRef.current = google;
        setGoogleAvailable(true);
        const btn = document.getElementById('google-pay-button');
        const onClick = (event) => { event.preventDefault(); handleWalletPay(googleMethodRef, 'Google Pay'); };
        btn?.addEventListener('click', onClick);
        cleanupFns.push(() => btn?.removeEventListener('click', onClick));
      }
    })();

    return () => {
      cancelled = true;
      cleanupFns.forEach((fn) => fn());
      googleMethodRef.current?.destroy?.().catch(() => {});
      appleMethodRef.current = null;
      googleMethodRef.current = null;
      setAppleAvailable(false);
      setGoogleAvailable(false);
    };
    // handleWalletPay only ever reads fresh state via latestRef and stable
    // setters — safe to omit here so this doesn't re-attach on every
    // keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [squareReady, grandTotal]);

  // Express checkout at the top of Step 1 — mounted independently of the
  // Step 2 wallets/card above, since Step 1 doesn't need Square's card
  // element and (unlike Step 2) has no address on file yet: requestContact
  // has each wallet's own sheet collect it instead. Gated on step === 1 the
  // same way Step 2's card is gated on step === 2 — the containers aren't
  // in the DOM at all while the other step is showing. Also depends on
  // grandTotal for the same reason as the Step 2 effect above — a
  // discount applied on Step 1 (the order summary's code field is visible
  // there too) needs these buttons to re-declare their total, not keep
  // showing/authorizing whatever was true before the code was entered.
  React.useEffect(() => {
    if (STRIPE_ONLY) return;
    if (step !== 1) return;
    let cancelled = false;
    const cleanupFns = [];

    (async () => {
      const amount = latestRef.current.grandTotal;

      const apple = await createApplePayButton(amount, null, { requestContact: true });
      if (!cancelled) {
        setExpressAppleAvailable(Boolean(apple));
        if (apple) expressAppleMethodRef.current = apple;
      }

      const google = await createGooglePayButton(amount, 'express-google-pay-button', null, { requestContact: true });
      if (cancelled) {
        google?.destroy?.().catch(() => {});
      } else if (google) {
        expressGoogleMethodRef.current = google;
        setExpressGoogleAvailable(true);
        const btn = document.getElementById('express-google-pay-button');
        const onClick = (event) => { event.preventDefault(); handleExpressWalletPay(expressGoogleMethodRef, 'Google Pay'); };
        btn?.addEventListener('click', onClick);
        cleanupFns.push(() => btn?.removeEventListener('click', onClick));
      }
    })();

    return () => {
      cancelled = true;
      cleanupFns.forEach((fn) => fn());
      expressGoogleMethodRef.current?.destroy?.().catch(() => {});
      expressAppleMethodRef.current = null;
      expressGoogleMethodRef.current = null;
      setExpressAppleAvailable(false);
      setExpressGoogleAvailable(false);
    };
    // handleExpressWalletPay only ever reads fresh state via latestRef and
    // stable setters — safe to omit here so this doesn't re-attach on
    // every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, grandTotal]);

  const subtotal = cart.reduce((sum, item) => sum + (item.originalPrice ?? item.price) * item.quantity, 0);
  const discountTotal = subtotal - total;

  // Apple Pay/Google Pay's button click handler is attached once (see the
  // wallet mount effect above) and can fire long after that — reading
  // email/shipping/cart/grandTotal through this ref instead of closing
  // over them directly means it always sees what's currently on the page,
  // not what was there at mount.
  const latestRef = React.useRef({});
  latestRef.current = { email, shipping, cart, grandTotal, discountCode: appliedDiscount?.code || '' };

  // Fires once the shopper's attention leaves the email field — a good
  // enough proxy for "entered their email" without hammering the KV store
  // on every keystroke. If they never complete the order, this is the only
  // record of them; lib/orderFulfillment.js upgrades the same entry to
  // 'purchased' if they do.
  const lastCapturedEmail=React.useRef('');
  const captureValidCheckoutEmail=(marketingConsent=newsletter,withdraw=false)=>{
    const clean=normalizeEmail(email);if(!clean)return;
    if(safeAdsContents({content_ids:cart.map(i=>i.id)})){rememberIdentity({email:clean});if(browserAdsGrant())refreshPixelIdentity(process.env.NEXT_PUBLIC_META_PIXEL_ID);}else clearIdentity();
    const key=clean+':'+String(marketingConsent);
    if(lastCapturedEmail.current===key&&!withdraw)return;lastCapturedEmail.current=key;
    fetch('/api/checkout-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email:clean,marketingConsent:marketingConsent===true,
        cart:cart.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity })),
        source: 'checkout',
        sessionId: getSessionId(),
        url:window.location.pathname,
      }),
      keepalive:true,
    }).then(r=>{if(!r.ok&&lastCapturedEmail.current===key)lastCapturedEmail.current='';}).catch(()=>{if(lastCapturedEmail.current===key)lastCapturedEmail.current='';});
    // Starts the abandoned-checkout email flow if they opted in
    // (lib/emailPlatform.js -> lib/email/).
    captureCheckoutEmail({email:clean,consent:marketingConsent===true,withdraw,cartValue:total,items:cart});
  };
  const handleEmailBlur=()=>captureValidCheckoutEmail();
  const handleNewsletterChoice=e=>{const opted=e.target.checked;setNewsletter(opted);captureValidCheckoutEmail(opted,!opted);};

  // Amazon Pay (lib/amazonPayClient.js) — an alternative to the card form
  // on Step 2, shown only once Amazon's button has actually rendered (it
  // stays hidden unless the AMAZON_PAY_* env vars are set). Same Meta
  // event-id handoff as the card path: the id generated here rides through
  // Amazon and back to /success's browser Purchase.
  const amazonOrderRef = React.useRef(null);
  amazonOrderRef.current = { email, shipping, cart, grandTotal, discountCode: appliedDiscount?.code || '' };
  const [amazonPayReady, setAmazonPayReady] = React.useState(false);
  React.useEffect(() => {
    if (STRIPE_ONLY) return;
    if (step !== 2) return undefined;
    let cancelled = false;
    renderAmazonPayButton('amazon-pay-button', {
      getOrder: () => {
        const { email, shipping, cart, grandTotal, discountCode } = amazonOrderRef.current;
        rememberIdentity({ email, phone: shipping.phone });
        trackCart('pay_attempt', { method: 'Amazon Pay' });
        return {
          amount: grandTotal, items: cart, email, shipping, discountCode,
          eventId: generateEventId(), url: window.location.href,
          attribution: getStoredAttribution(), sessionId: getSessionId(), storeName: 'ANESE',
        };
      },
      onError: setError,
    }).then((ok) => { if (!cancelled) setAmazonPayReady(ok); }).catch(() => {});
    return () => { cancelled = true; setAmazonPayReady(false); };
  }, [step]);

  const handleApplyDiscount = async (codeArg) => {
    // The sale callout passes its code; the Apply button passes a click event.
    const code = typeof codeArg === 'string' ? codeArg : discountCode;
    if (!code.trim() || submitting || checkingDiscountRef.current) return null;
    checkingDiscountRef.current = true;
    setCheckingDiscount(true);
    setError(current => /discount|promo.*code/i.test(current) ? '' : current);
    setDiscountMessage('Checking…');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const data = await applyDiscount(code, {
      signal: controller.signal,
      preserveOnFailure: true,
      checkoutFallback: true,
      shouldApply: candidate => !(hasBootyDuoOffer && findCheckoutFallbackDiscount(candidate.code))
        && discountSavings(candidate, total) >= discountSavings(appliedDiscount, total),
    }).finally(() => {
      clearTimeout(timeout);
      checkingDiscountRef.current = false;
      setCheckingDiscount(false);
    });
    if (data.valid && data.applied === false) {
      setDiscountMessage(hasBootyDuoOffer && findCheckoutFallbackDiscount(data.code)
        ? 'The Booty Duo special price is already included.'
        : 'Your better discount is already applied.');
    } else if (data.valid) {
      setDiscountMessage(`${checkoutDiscountLabel(data)} applied.`);
    } else if (data.blocked) {
      setDiscountMessage(data.message);
    } else if (data.error) {
      setDiscountMessage('Could not check that code — please try again.');
    } else {
      setDiscountMessage('That code isn’t valid.');
      trackCart('discount_rejected', { code });
    }
    return data;
  };

  const goToStep = (n) => {
    setError('');
    setStep(n);
  };

  // Shared by the card submit handler below and the Apple Pay/Google Pay
  // click handlers — every Square payment method resolves to the same
  // single-use token shape, so charging and fulfilling it is identical
  // regardless of which method produced it. Reads email/shipping/cart/
  // grandTotal from latestRef rather than closed-over state since the
  // wallet path can fire long after the render that created its handler.
  const completeSquareOrder = async (token, paymentMethodLabel, overrides = {}) => {
    const { email, shipping, cart, grandTotal, discountCode } = { ...latestRef.current, ...overrides };
    const purchaseEventId = generateEventId();

    const res = await paymentFetch('/api/square-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        amount: grandTotal,
        items: cart,
        email,
        shipping,
        eventId: purchaseEventId,
        url: window.location.href,
        paymentMethod: paymentMethodLabel,
        discountCode,
        attribution: getStoredAttribution(),
        sessionId: getSessionId(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Payment failed');

    rememberIdentity({email});
    sessionStorage.setItem('anese-purchase', JSON.stringify({
      advertisingEligible: Boolean(browserAdsGrant()),
      eventId: purchaseEventId,
      orderId: data.id,
      amount: grandTotal,
      contentIds: cart.map((i) => i.id),
      contents: cart.map((i) => ({ id: i.id, quantity: i.quantity, item_price: i.price })),
    }));
    clearCheckoutProgress();
    await router.push('/success');
    clear();
  };

  // Apple Pay / Google Pay only render their own button — there's
  // no "Place your order" click to hang the usual form-level required-field
  // validation off of, so this checks email/shipping directly before
  // approving (belt-and-suspenders here since Step 2 can't be reached
  // without Step 1's own native validation having already passed).
  const handleWalletPay = async (methodRef, label) => {
    setError('');
    const { email, shipping } = latestRef.current;
    if (shippingAddressError) { setError(shippingAddressError); return; }
    const addrOk = Boolean(shipping.address.trim() && shipping.city.trim() && shipping.state && shipping.zip.trim());
    if (!email.trim() || !addrOk) {
      setError(`Enter your email and shipping address before paying with ${label}.`);
      return;
    }
    if (!methodRef.current) return;
    setSubmitting(true);
    try {
      const token = await tokenizeWallet(methodRef.current);
      trackCart('pay_attempt', { method: label });
      await completeSquareOrder(token, `Square (${label})`);
    } catch (err) {
      if (!err.cancelled) {
        setError(err.message || 'Something went wrong. Please try again.');
        trackCart('pay_failed', { method: label, message: err.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Express checkout buttons at the top of Step 1 collect the shipping
  // contact from the wallet's own sheet (requestContact on the mount
  // effect above) rather than reading the Step 1 form, which isn't filled
  // in yet when these are used. tokenizeWalletWithContact
  // (lib/squareClient.js) hands back both the token and whatever contact
  // the sheet collected; its own extractWalletContact returns null if the
  // essentials (street, city, postal code) aren't all present, so a charge
  // is never attempted with nowhere to ship it — the shopper falls back to
  // the form below instead.
  const handleExpressWalletPay = async (methodRef, label) => {
    setError('');
    if (!methodRef.current) return;
    setSubmitting(true);
    try {
      const { token, contact } = await tokenizeWalletWithContact(methodRef.current);
      if (!contact) {
        setError(`${label} didn’t return a shipping address. Please continue with the form below.`);
        return;
      }
      trackCart('pay_attempt', { method: label });
      await completeSquareOrder(token, `Square (${label})`, { email: contact.email, shipping: contact });
    } catch (err) {
      if (!err.cancelled) {
        setError(err.message || 'Something went wrong. Please try again.');
        trackCart('pay_failed', { method: label, message: err.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Each step is real native <form> validation — required/type="email" on
  // whichever fields are actually mounted for the current step (a step
  // that isn't showing has its inputs removed from the DOM entirely, not
  // just hidden, so the browser only ever validates what's on screen).
  const handleStepSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (step === 1) {
      captureValidCheckoutEmail();
      trackCart('address');
      goToStep(2);
      return;
    }

    if (STRIPE_ONLY) { await stripeSubmitRef.current?.(); return; }

    // Step 2 — charge via Square's Card element.
    if (!squareReady || !squareCardRef.current) {
      setError('Payment form is still loading — please wait a moment and try again.');
      return;
    }
    setSubmitting(true);
    try {
      // verificationDetails deliberately omitted entirely (not just
      // billingContact): passing ANY verificationDetails object — even with
      // billingContact removed — still routes tokenize() through Square's
      // separate buyer-verification call, which has previously rejected this
      // account's location even though that same location processes real
      // charges fine. The wallet buttons above call tokenize() with no
      // arguments and always succeed — mirroring that here avoids the
      // broken verification call.
      trackCart('pay_attempt', { method: 'Card' });
      const token = await tokenizeSquareCard(squareCardRef.current);
      await completeSquareOrder(token, 'Square');
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
      trackCart('pay_failed', { method: 'Card', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  if (!hydrated || cart.length === 0) return null;

  if (STRIPE_ONLY) {
    const oneInput = { ...bigInput, height: 52, padding: '0 12px', border: '1px solid #aaa', borderRadius: 6 };
    const section = { marginTop: 24 };
    const oneLabel = { fontSize: 14, margin: '12px 0 8px', fontWeight: 600, color: T.ink };
    const sectionTitle = { ...stepTitle, fontSize: 18, lineHeight: '24px', fontWeight: 700 };
    const showPayment = step === 2 && stripeAddressReady;
    const paymentBlock = checkingDiscount ? { target: 'pay', message: 'Checking your order total. Please wait a moment.' }
      : !sameBilling && !separateBillingReady ? { target: 'billing', message: 'Complete the billing address or use your shipping address.' }
      : !stripeReady ? { target: 'payment', message: stripeStartupError ? 'Payment is temporarily unavailable. Your bag is saved.' : 'Secure payment is connecting. Give it a moment.' }
      : !paymentComplete ? { target: 'payment', message: 'Complete the payment details below to continue.' }
      : null;
    const paymentReady = !paymentBlock;
    const showPayHelp = form => {
      if (!paymentBlock || !form) return;
      const { target } = paymentBlock;
      setPayHelp(target);
      requestAnimationFrame(() => {
        const section = form.querySelector(`[data-pay-section="${target}"]`);
        section?.scrollIntoView({ block: 'nearest' });
        const invalid = section?.querySelector('input:invalid, select:invalid');
        if (invalid) invalid.reportValidity();
        else if (target === 'payment' && stripeReady && !paymentComplete) void validatePaymentRef.current?.();
        else section?.querySelector('button:not(:disabled), input, select')?.focus({ preventScroll: true });
      });
    };
    const helpAt = target => payHelp === target && paymentBlock?.target === target
      ? <p id="checkout-pay-help" role="alert" style={{ ...errorText, margin: '8px 0' }}>{paymentBlock.message}</p> : null;
    const actionStyle = { ...bigButton, height: 54, borderRadius: 6, marginTop: 24 };
    return (
      <OnePageCheckout total={grandTotal} summary={<OrderItemsPanel cart={cart} subtotal={subtotal} discountTotal={discountTotal}
        codeDiscountAmount={codeDiscountAmount} appliedDiscount={appliedDiscount} shippingCost={shippingCost} addressEntered={addressEntered}
        grandTotal={grandTotal} discountCode={discountCode} setDiscountCode={setDiscountCode} discountMessage={discountMessage}
        setDiscountMessage={setDiscountMessage} clearDiscount={clearDiscount} handleApplyDiscount={handleApplyDiscount}
        hidePromotion puertoRicoShippingNotice={puertoRico} />}>
        <form style={{ position: 'relative' }} aria-label={showPayment ? 'Payment details' : 'Contact and delivery'} onSubmit={async (e) => {
          e.preventDefault();
          if (submitting) return;
          if (!showPayment) {
            if (!stripeAddressReady) {
              setError('Enter your email and complete delivery address to continue.');
              return;
            }
            captureValidCheckoutEmail();
            if (!trackedAddressRef.current) {
              trackedAddressRef.current = true;
              trackCart('address');
            }
            goToStep(2);
            return;
          }
          if (!paymentReady || checkingDiscountRef.current || !stripeSubmitRef.current) {
            showPayHelp(e.currentTarget);
            return;
          }
          setPayHelp(null);
          setError('');
          await stripeSubmitRef.current();
        }}>
          <ExpressStripeCheckout amount={discountedTotal + standardShippingCost} items={cart} discountCode={appliedDiscount?.code || ''}
            freeShipping={standardShippingCost === 0} disabled={submitting || checkingDiscount} onBusy={setSubmitting}
            getContext={() => ({ eventId: generateEventId(), url: window.location.href, attribution: getStoredAttribution(), sessionId: getSessionId() })} />

         {!showPayment && <>
          <section aria-labelledby="checkout-contact">
            <h1 id="checkout-contact" style={sectionTitle} tabIndex={-1} ref={stripeStepHeadingRef}>Contact</h1>
            <input type="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => { if (getIdentity().email && normalizeEmail(e.target.value) !== getIdentity().email) clearIdentity(); setEmail(e.target.value); }}
              onBlur={handleEmailBlur} style={{ ...oneInput, marginTop: 12 }} autoComplete="email" required />
            <p style={{fontSize:11,margin:"5px 0 8px"}}>Email is used for your order. For optional advertising measurement, see <Link href="/privacy#privacy-choices" style={{textDecoration:"underline"}}>Privacy Choices</Link>.</p>
            <label style={{ ...checkboxLabel, gap: 8 }}>
              <input type="checkbox" checked={newsletter} onChange={handleNewsletterChoice} />
              Email me with offers and checkout reminders
            </label>
          </section>
          <section style={section} aria-labelledby="checkout-delivery">
            <h2 id="checkout-delivery" style={sectionTitle}>Delivery</h2>
            <label htmlFor="checkout-country" style={{ display: 'block', ...oneLabel }}>Country/Region</label>
            <select id="checkout-country" aria-label="Country/Region" defaultValue="United States" style={{ ...oneInput, marginBottom: 8 }}>
              <option>United States</option>
            </select>
            <AddressFields value={shipping} onChange={setShipping} idPrefix="ship" inputStyle={oneInput} simplified allowPuertoRico />
            {shippingAddressError && shipping.zip.length >= 5 && shipping.state && <p role="alert">{shippingAddressError}</p>}
          </section>

          </>}
          {showPayment && <>
            <div style={{ background: '#fafafa', border: '1px solid #ddd', borderRadius: 6, padding: 16, fontSize: 13 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px 12px', marginBottom: 8 }}>
                <h1 ref={stripeStepHeadingRef} tabIndex={-1} style={sectionTitle}>Delivering to</h1>
                <button type="button" disabled={submitting} onClick={() => goToStep(1)}
                  style={{ border: 0, padding: '4px 0', background: 'transparent', color: T.ink, font: 'inherit', textDecoration: 'underline', cursor: submitting ? 'default' : 'pointer' }}>
                  Change contact or delivery
                </button>
              </div>
              {shipping.name?.trim() && <div style={{ overflowWrap: 'anywhere' }}>{shipping.name.trim()}</div>}
              <div style={{ overflowWrap: 'anywhere' }}>{email.trim()}</div>
              <div style={{ overflowWrap: 'anywhere' }}>{[shipping.address, shipping.apt, shipping.city, `${shipping.state} ${shipping.zip}`].filter(Boolean).join(', ')}</div>
            </div>
            <section style={section} aria-labelledby="checkout-billing" data-pay-section="billing">
              {helpAt('billing')}
              <h2 id="checkout-billing" style={{ ...sectionTitle, marginBottom: 12 }}>Billing address</h2>
              <label style={{ ...checkboxLabel, marginTop: 0, gap: 8 }}>
                <input type="checkbox" checked={sameBilling} onChange={(e) => setSameBilling(e.target.checked)} />
                Use shipping address as billing address
              </label>
              {!sameBilling && <div style={{ marginTop: 12 }}>
                <AddressFields value={billing} onChange={setBilling} idPrefix="bill" inputStyle={oneInput} simplified allowPuertoRico />
              </div>}
            </section>
          </>}
          <section style={showPayment ? section : { position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none', visibility: 'hidden' }}
            aria-hidden={!showPayment} inert={showPayment ? undefined : ''} aria-labelledby="checkout-payment" data-pay-section="payment">
            <h2 id="checkout-payment" style={sectionTitle}>Payment</h2>
            {helpAt('payment')}
            <p style={{ fontSize: 14, color: T.soft, margin: '8px 0 12px' }}>All transactions are secure and encrypted.</p>
            <DeferredStripePayment validateRef={validatePaymentRef} onComplete={setPaymentComplete} onStartupError={setStripeStartupError}
              submitRef={stripeSubmitRef} onReady={setStripeReady} onBusy={setSubmitting} disabled={submitting} onError={setError}
              getBillingAddress={() => sameBilling ? shipping : separateBillingReady ? billing : null}
              getPayload={() => ({ amount: discountedTotal + standardShippingCost, items: cart, email: email.trim(), shipping: { ...shipping, method: null },
                discountCode: appliedDiscount?.code || '', freeShipping: standardShippingCost === 0, shippingProtection: 0,
                eventId: generateEventId(), url: window.location.href, attribution: getStoredAttribution(), sessionId: getSessionId() })} />
          </section>
          {error && <p role="alert" ref={errorRef} style={errorText}>{error}</p>}
          <div data-pay-section="pay">
            {showPayment && <PayOrderRecap items={cart} total={grandTotal} eligibleDelivery={eligibleDelivery}
              estimatedTotal={checkingDiscount || !stripeReady} />}
            {helpAt('pay')}
            <button type="submit" disabled={submitting} aria-disabled={showPayment && !paymentReady || undefined}
              aria-describedby={showPayment && payHelp === paymentBlock?.target ? 'checkout-pay-help' : undefined}
              onClick={e => {
                if (!showPayment || paymentReady) return;
                e.preventDefault();
                showPayHelp(e.currentTarget.form);
              }}
              style={{ ...actionStyle, opacity: submitting || (showPayment && !paymentReady) ? 0.6 : 1 }}>
              {submitting ? 'Processing…' : showPayment ? 'Place your order' : 'Continue to payment'}
            </button>
          </div>
        </form>
      </OnePageCheckout>
    );
  }

  return (
    <div>
      <TopBanner forcePromo />
      <header className="desktop-topbar" style={topbar}>
        <div style={{ ...S.wrap, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 112 }}>
          <Link href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
            <img src="/images/anese_logo_transparent.png" alt="anese" style={{ height: 84, width: 'auto' }} />
          </Link>
        </div>
      </header>

      {/* Mobile-only compact header — centered logo, no total (the same
          totals already show inline via OrderItemsPanel at the top of the
          form column below, on every breakpoint). */}
      <header className="mobile-topbar" style={mobileTopbar}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
          <img src="/images/anese_logo_transparent.png" alt="anese" style={{ height: 52, width: 'auto' }} />
        </Link>
      </header>

      <div className="checkout-grid" style={checkoutGrid}>
        <div className="form-col" style={formCol}>
          <div ref={formTopRef} />
          {/* Desktop already has the same info in the sticky sidebar aside
              below — this inline panel is mobile-only there (that sidebar
              is hidden under 861px), so keeping it here too on desktop
              would just duplicate it above the shipping form. Collapsed
              into an accordion by default on mobile so the itemized
              breakdown doesn't push the actual form below the fold. */}
          <div className="mobile-order-summary">
            <button
              type="button"
              onClick={() => setOrderSummaryOpen((o) => !o)}
              style={orderSummaryToggle}
              aria-expanded={orderSummaryOpen}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{orderSummaryOpen ? 'Hide' : 'Show'} order summary</span>
                <span style={{ fontSize: 10, transform: orderSummaryOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>▾</span>
              </span>
              <span style={{ fontFamily: T.sans, fontSize: 16, fontWeight: 700 }}>${grandTotal.toFixed(2)}</span>
            </button>
            {orderSummaryOpen && (
              <div style={{ marginTop: 12 }}>
                <OrderItemsPanel
                  cart={cart}
                  subtotal={subtotal}
                  discountTotal={discountTotal}
                  codeDiscountAmount={codeDiscountAmount}
                  appliedDiscount={appliedDiscount}
                  shippingCost={shippingCost}
                  addressEntered={addressEntered}
                  grandTotal={grandTotal}
                  discountCode={discountCode}
                  setDiscountCode={setDiscountCode}
                  discountMessage={discountMessage}
                  setDiscountMessage={setDiscountMessage}
                  clearDiscount={clearDiscount}
                  handleApplyDiscount={handleApplyDiscount}
                />
              </div>
            )}
          </div>

          <form
            onSubmit={handleStepSubmit}
            onKeyDown={(e) => {
              if (step === 2 && e.key === 'Enter' && e.target.type !== 'submit') e.preventDefault();
            }}
          >
            {step === 1 && (
              <section style={{ marginTop: 28 }}>
                {/* Express checkout — Apple Pay / Google Pay up front,
                    before the shopper has typed anything. Unlike the
                    Step 2 wallet buttons below (which reuse the address
                    already entered in Step 1), these are built with
                    requestContact so the wallet's own sheet collects name,
                    email, and shipping address itself — see
                    handleExpressWalletPay. Only rendered once at least one
                    wallet is confirmed available, same tri-state pattern as
                    Step 2. */}
                <div style={{ display: (expressAppleAvailable || expressGoogleAvailable) ? 'block' : 'none' }}>
                  <p style={{ ...fieldGroupLabel, textAlign: 'center' }}>Express checkout</p>
                  {/* Two-column when both wallets are available (Shopify-style
                      express row); a lone wallet still gets the full width via
                      gridColumn: '1 / -1' rather than being stranded in one
                      narrow half. */}
                  <div style={{ display: 'grid', gridTemplateColumns: (expressAppleAvailable && expressGoogleAvailable) ? '1fr 1fr' : '1fr', gap: 10 }}>
                    <div style={{ display: expressAppleAvailable ? 'block' : 'none' }}>
                      <button
                        type="button"
                        className="apple-pay-button"
                        aria-label="Apple Pay"
                        onClick={() => handleExpressWalletPay(expressAppleMethodRef, 'Apple Pay')}
                      />
                    </div>
                    <div style={{ display: expressGoogleAvailable ? 'block' : 'none' }}>
                      <div id="express-google-pay-button" style={walletButtonContainer} />
                    </div>
                  </div>
                  <div style={orDivider}>
                    <span style={orDividerLine} />
                    <span style={orDividerText}>or</span>
                    <span style={orDividerLine} />
                  </div>
                </div>

                <div style={{ marginTop: 30 }}>
                  <p style={fieldGroupLabel}>Shipping address</p>
                  <AddressFields value={shipping} onChange={setShipping} idPrefix="ship" inputStyle={bigInput} simplified allowPuertoRico />
                  {shippingAddressError && shipping.zip.length >= 5 && shipping.state && <p role="alert">{shippingAddressError}</p>}
                  {puertoRico && <p style={{ color: T.soft, fontSize: 13 }}>Allow at least 10 days in transit to Puerto Rico. Mainland delivery estimates and holiday deadlines do not apply.</p>}
                </div>

                <div style={{ marginTop: 26 }}>
                  <p style={fieldGroupLabel}>Country</p>
                  <select value="United States" readOnly style={{ ...bigInput, color: T.soft }}>
                    <option>United States</option>
                  </select>
                </div>

                <h1 style={{ ...stepTitle, marginTop: 30 }}>Contact</h1>

                <div style={{ marginTop: 18 }}>
                  <input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => { if (getIdentity().email && normalizeEmail(e.target.value) !== getIdentity().email) clearIdentity(); setEmail(e.target.value); }}
                    onBlur={handleEmailBlur}
                    style={bigInput}
                    autoComplete="email"
                    required
                  />
                  <p style={{fontSize:11,margin:"5px 0 8px"}}>Email is used for your order. For optional advertising measurement, see <Link href="/privacy#privacy-choices" style={{textDecoration:"underline"}}>Privacy Choices</Link>.</p>
                  <label style={checkboxLabel}>
                    <input type="checkbox" checked={newsletter} onChange={handleNewsletterChoice} />
                    Email me with offers and checkout reminders
                  </label>
                </div>

                {error && <p ref={errorRef} style={errorText}>{error}</p>}

                <button type="submit" style={{ ...bigButton, marginTop: 24 }}>
                  Continue to final step
                </button>

                <div className="mobile-reviews-carousel">
                  <ReviewsCarousel reviews={FEATURED_REVIEWS} />
                </div>
              </section>
            )}

            {step === 2 && (
              <section style={{ marginTop: 28 }}>
                <h1 style={stepTitle}>How do you want to pay?</h1>
                <p style={{ fontSize: 13, color: T.soft, marginTop: 10 }}>All transactions are secure and encrypted.</p>

                {/* Every way to pay other than typing a card, stacked above the
                    card form: Square's Apple Pay / Google Pay, then Amazon
                    Pay. Each one shows only when it's actually available,
                    and the "or pay by card" line only when at least one of
                    them is.

                    Google Pay's container always exists in the DOM (hidden
                    via display:none, not conditional rendering) since
                    Square's attach() needs to find it by id before we know
                    whether that wallet is available on this browser/device.
                    Apple Pay has no attach()/container at all — it's our own
                    native <button>, styled with Safari's -apple-pay-button
                    appearance. Amazon renders its own button into its
                    container once it's configured; until then it stays empty
                    and takes no space. */}
                {!STRIPE_ONLY && <>
                <div style={{ marginTop: 20 }}>
                  <ShopPayWallet email={email} shippingCost={shippingCost} grandTotal={grandTotal} discountCode={appliedDiscount?.code || ''}
                    purchaseKey="anese-purchase" onBusy={setSubmitting} onError={setError} />
                  <div style={{ display: (appleAvailable || googleAvailable) ? 'grid' : 'none', gridTemplateColumns: (appleAvailable && googleAvailable) ? '1fr 1fr' : '1fr', gap: 10, marginBottom: 10 }}>
                    <div style={{ display: appleAvailable ? 'block' : 'none' }}>
                      <button
                        type="button"
                        className="apple-pay-button"
                        aria-label="Apple Pay"
                        onClick={() => handleWalletPay(appleMethodRef, 'Apple Pay')}
                      />
                    </div>
                    <div style={{ display: googleAvailable ? 'block' : 'none' }}>
                      <div id="google-pay-button" style={walletButtonContainer} />
                    </div>
                  </div>
                  <div id="amazon-pay-button" />
                  {(appleAvailable || googleAvailable || amazonPayReady) && <p style={{ fontSize: 12, color: T.soft, textAlign: 'center', margin: '12px 0 0' }}>or pay by card</p>}
                </div>

                </>}

                <StripeCheckoutButton submitRef={stripeSubmitRef} onReady={setStripeReady} onBusy={setSubmitting} disabled={submitting} onError={setError} getPayload={() => ({ amount: grandTotal, items: cart, email, shipping: { ...shipping, method: null }, discountCode: appliedDiscount?.code || '', freeShipping: shippingCost === 0, shippingProtection: 0, eventId: generateEventId(), url: window.location.href, attribution: getStoredAttribution(), sessionId: getSessionId() })} />

                {!STRIPE_ONLY && <>
                <div style={{ ...paymentList, marginTop: 20 }}>
                  <div style={accordionRow}>
                    <span style={{ fontWeight: 700, fontSize: 16 }}>Credit or Debit Card</span>
                  </div>
                  <div style={accordionBody}>
                    {/* Square's Web Payments SDK renders its own card
                        number/expiry/CVC/postal fields into this container,
                        including its own network-brand logo as you type —
                        see the mount effect above. Nothing here reads or
                        holds the raw card data. */}
                    <div id="square-card-container" style={squareCardContainer} />
                    {!squareReady && !squareError && (
                      <p style={{ fontSize: 12, color: T.soft, marginTop: 8 }}>Loading payment form…</p>
                    )}
                    {squareError && (
                      <p style={{ fontSize: 12, color: '#a13d2b', marginTop: 8 }}>{squareError}</p>
                    )}
                        <div className="card-reassurance">
                          <span className="accepted-card-logos" role="img" aria-label="Visa, Mastercard, American Express and Discover accepted">
                            {/* Official Square artwork; show its four major US card brands. */}
                            <img src="/images/square-accepted-cards.png" alt="" width="6033" height="462" />
                          </span>
                          <p><span aria-hidden="true">🔒</span> Secure checkout powered by Square.<br />Your card details are encrypted and never stored on our servers.</p>
                        </div>
                  </div>
                </div>

                </>}
                <div style={{ marginTop: 20 }}>
                  <p style={fieldGroupLabel}>Billing address</p>
                  <div style={billingRecap}>
                    <CheckIcon style={{ color: T.ink, flexShrink: 0, marginTop: 3 }} />
                    <div>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>Same as shipping address</div>
                      <div style={{ color: T.soft, fontSize: 13, lineHeight: 1.6 }}>
                        {shipping.name}<br />
                        {shipping.address}{shipping.apt ? `, ${shipping.apt}` : ''}<br />
                        {shipping.city}, {shipping.state} {shipping.zip}
                      </div>
                    </div>
                  </div>
                </div>

                {error && <p ref={errorRef} style={errorText}>{error}</p>}

                <PayOrderRecap items={cart} total={grandTotal} eligibleDelivery={eligibleDelivery}
                  estimatedTotal={checkingDiscount || !addressEntered} />
                <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
                  <button type="button" onClick={() => goToStep(1)} style={bigButtonSecondary} disabled={submitting}>
                    Back
                  </button>
                  <button type="submit" disabled={submitting || !(STRIPE_ONLY ? stripeReady : squareReady)} style={{ ...bigButton, flex: 1, opacity: submitting || !(STRIPE_ONLY ? stripeReady : squareReady) ? 0.6 : 1 }}>
                    {submitting ? 'Processing…' : 'Place your order'}
                  </button>
                </div>

                <div className="mobile-reviews-carousel">
                  <ReviewsCarousel reviews={FEATURED_REVIEWS} />
                </div>

                <div style={secureNote}>
                  <LockIcon />
                  <span>256-bit SSL encrypted &middot; your card details never touch our servers</span>
                </div>
                <p style={{ fontSize: 11, color: T.soft, textAlign: 'center', marginTop: 8 }}>
                  Payments securely processed by {STRIPE_ONLY ? 'Stripe' : 'Square'}
                </p>
              </section>
            )}
          </form>
        </div>

        <aside className="order-summary" style={summaryCol}>
          <div style={{ maxHeight: 340, overflowY: 'auto', marginBottom: 20 }}>
            {cart.map((item) => (
              <div key={item.id} style={summaryItem}>
                <div style={summaryImgWrap}>
                  <ProductVisual id={item.id} images={item.images} alt={item.name} width={48} staticImage />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14 }}>{item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}</div>
                  <div style={{ fontSize: 12, color: T.soft, marginTop: 2 }}>{item.size}</div>
                </div>
                <div style={{ fontSize: 14 }}>${(item.price * item.quantity).toFixed(2)}</div>
              </div>
            ))}
          </div>

          <div style={{ marginBottom: 16 }}><CheckoutDiscount hidePromotion discountCode={discountCode} setDiscountCode={setDiscountCode} discountMessage={discountMessage} setDiscountMessage={setDiscountMessage} appliedDiscount={appliedDiscount} clearDiscount={clearDiscount} handleApplyDiscount={handleApplyDiscount} /></div>

          <div style={summaryRow}>
            <span style={{ color: T.soft }}>Subtotal</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
          {discountTotal > 0 && (
            <div style={summaryRow}>
              <span style={{ color: T.soft }}>Discount</span>
              <span>−${discountTotal.toFixed(2)}</span>
            </div>
          )}
          {codeDiscountAmount > 0 && (
            <div style={summaryRow}>
              <span style={{ color: T.soft }}>Promo ({checkoutDiscountLabel(appliedDiscount)})</span>
              <span>−${codeDiscountAmount.toFixed(2)}</span>
            </div>
          )}
          <div style={summaryRow}>
            <span style={{ color: T.soft }}>Shipping</span>
            <span>{!addressEntered ? 'Enter address' : (shippingCost === 0 ? 'Free' : `$${shippingCost.toFixed(2)}`)}</span>
          </div>
          <div style={{ ...summaryRow, borderTop: `1px solid ${T.line}`, paddingTop: 16, marginTop: 6 }}>
            <span style={{ fontFamily: T.sans, fontSize: 18 }}>Total</span>
            <span style={{ fontFamily: T.sans, fontSize: 20 }}>${grandTotal.toFixed(2)}</span>
          </div>

          <FeaturedReviews reviews={FEATURED_REVIEWS} />
        </aside>
      </div>

      <div style={reassuranceWrap}>
        <div className="reassurance-grid" style={reassuranceGrid}>
          {[
            [ShipIcon, 'Free shipping on orders over $50', 'Ships within 1 business day.'],
            [ReturnIcon, '30-day returns', 'Not the right fit? Send it back for a full refund.'],
            [LockIcon, 'Secure checkout', `Payments encrypted and processed by ${STRIPE_ONLY ? 'Stripe' : 'Square'}.`],
            [LeafIcon, 'Vegan & cruelty-free', 'Every formula, always.'],
          ].map(([Icon, title, copy]) => (
            <div key={title} style={reassuranceItem}>
              <Icon style={{ color: T.ink, flexShrink: 0 }} />
              <div>
                <div style={{ fontFamily: T.sans, fontSize: 13, fontWeight: 700, color: T.ink }}>{title}</div>
                <div style={{ fontSize: 12, color: T.soft, marginTop: 2 }}>{copy}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={legalLinks}>
        <Link href="/terms">Terms & Conditions</Link>
        <Link href="/privacy">Privacy Policy</Link><Link href="/privacy#privacy-choices">Privacy Choices / Do Not Sell or Share</Link>
        <Link href="/returns">Return Policy</Link>
        <Link href="/shipping">Shipping Policy</Link>
      </div>

      <style jsx>{`
        :global(#square-card-container .sq-card-message:empty) { display: none; }
        .card-reassurance { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; padding-top: 14px; }
        .accepted-card-logos { display: block; flex: 0 0 180px; width: 180px; height: 24px; overflow: hidden; }
        .accepted-card-logos img { display: block; width: auto; max-width: none; height: 24px; }
        .card-reassurance p { margin: 0; font-size: 11px; line-height: 1.5; color: #605750; }
        :global(.row-2) { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .mobile-topbar { display: none; }
        .checkout-grid { grid-template-columns: 1.35fr 1fr; }
        .form-col { padding: 32px 20px; }
        .reassurance-grid { grid-template-columns: repeat(4, 1fr); }
        @media (max-width: 860px) {
          .reassurance-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 480px) {
          .reassurance-grid { grid-template-columns: 1fr; }
        }
        .order-summary { display: block; }
        @media (min-width: 861px) {
          .order-summary {
            position: sticky;
            top: 24px;
            align-self: start;
            max-height: calc(100vh - 48px);
            overflow-y: auto;
          }
        }
        .mobile-order-summary { display: block; }
        .mobile-reviews-carousel { display: none; }
        @media (max-width: 860px) {
          .checkout-grid { grid-template-columns: 1fr; }
          .desktop-topbar { display: none; }
          .mobile-topbar { display: flex; }
          .order-summary { display: none; }
          .form-col { padding: 32px 25px; }
          .mobile-reviews-carousel { display: block; margin-top: 20px; }
        }
        @media (min-width: 861px) {
          .mobile-order-summary { display: none; }
        }
        .apple-pay-button {
          display: inline-block;
          width: 100%;
          height: 48px;
          border: none;
          border-radius: 6px;
          -webkit-appearance: -apple-pay-button;
          -apple-pay-button-type: buy;
          -apple-pay-button-style: black;
        }
        @supports not (-webkit-appearance: -apple-pay-button) {
          .apple-pay-button { display: none; }
        }
      `}</style>
    </div>
  );
}

const topbar = { borderBottom: `1px solid ${T.line}`, textAlign: 'center' };
// display is deliberately NOT set here — inline styles always beat CSS
// rules, so if 'none' were set inline here, the <style jsx> media query
// below meant to show this at mobile widths could never override it.
const mobileTopbar = {
  alignItems: 'center', justifyContent: 'center',
  padding: '14px 20px', borderBottom: `1px solid ${T.line}`, background: T.white,
};
const checkoutGrid = { display: 'grid', maxWidth: 1280, margin: '0 auto', columnGap: 40, rowGap: 20 };
const formCol = { borderRight: `1px solid ${T.line}` };
const summaryCol = { padding: '32px 40px', background: T.white };
const secureNote = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, fontSize: 12, color: T.soft };
const stepTitle = { fontFamily: T.sans, fontWeight: 700, fontSize: 22, margin: 0, color: T.ink, lineHeight: 1.25 };
const fieldGroupLabel = {
  fontSize: 11, letterSpacing: '0.04em', textTransform: 'uppercase', color: T.soft, fontWeight: 700, marginBottom: 10,
};
// Bigger than the old `input` (58px vs 44px tall, 14px radius vs 4px) —
// large touch-friendly fields, easy to press on phone. fontSize stays 16px
// or higher — below that, iOS Safari auto-zooms the whole page in when a
// shopper taps into any of these fields.
const bigInput = {
  width: '100%', height: 58, padding: '0 18px', border: `1px solid ${T.line}`, background: T.white,
  fontFamily: T.sans, fontSize: 16, fontWeight: 400, color: T.ink, outline: 'none', boxSizing: 'border-box', borderRadius: 14,
};
const bigButton = {
  ...S.btnFill, width: '100%', height: 60, borderRadius: 14, justifyContent: 'center',
  fontSize: 15, letterSpacing: 'normal', textTransform: 'none', fontWeight: 700,
};
const bigButtonSecondary = {
  ...S.btnOutline, height: 60, borderRadius: 14, justifyContent: 'center', padding: '0 26px',
  fontSize: 15, letterSpacing: 'normal', textTransform: 'none', fontWeight: 700,
};
const smallOutlineButton = {
  ...S.btnOutline, height: 58, borderRadius: 14, justifyContent: 'center', padding: '0 22px',
  fontSize: 13, letterSpacing: 'normal', textTransform: 'none', fontWeight: 700,
};
const checkboxLabel = { display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, fontSize: 13, color: T.soft };
const paymentList = { border: `1.5px solid ${T.ink}`, borderRadius: 14, background: T.white, overflow: 'hidden' };
const accordionRow = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '18px 18px', borderBottom: `1px solid ${T.line}`, background: T.white,
};
const accordionBody = { padding: '16px 18px', background: T.white };
const squareCardContainer = { minHeight: 48 };
const orDivider = { display: 'flex', alignItems: 'center', gap: 12, margin: '14px 0 0' };
const orDividerLine = { flex: 1, height: 1, background: T.line };
const orDividerText = { fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: T.soft };
const walletButtonContainer = { width: '100%', height: 48, border: 'none', overflow: 'hidden' };
const billingRecap = {
  display: 'flex', gap: 12, padding: 16, border: `1.5px solid ${T.line}`, borderRadius: 14, background: T.white, fontSize: 14,
};
const reviewCard = { padding: 16, border: `1.5px solid ${T.line}`, borderRadius: 14, background: T.white, fontSize: 14 };
const orderSummaryToggle = {
  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  padding: '16px 18px', border: `1.5px solid ${T.line}`, borderRadius: 14, background: T.white,
  cursor: 'pointer', fontFamily: T.sans, fontSize: 13, color: T.ink,
};
const featuredReviewsWrap = { marginTop: 28, paddingTop: 24, borderTop: `1px solid ${T.line}` };
const featuredReviewCard = { padding: 16, border: `1.5px solid ${T.line}`, borderRadius: 14, background: T.paper, marginTop: 12 };
const carouselDots = { display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 };
const carouselDot = { width: 6, height: 6, borderRadius: '50%' };
const errorText = { color: '#a13d2b', fontSize: 13, marginTop: 16 };
const summaryItem = { display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0' };
const summaryImgWrap = { position: 'relative', width: 48, height: 48, flexShrink: 0, overflow: 'hidden', border: `1px solid ${T.line}`, background: T.white };
const summaryRow = { display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 14 };
const reassuranceWrap = { borderTop: `1px solid ${T.line}`, background: T.paper };
const reassuranceGrid = { maxWidth: 1280, margin: '0 auto', padding: '32px 40px', display: 'grid', gap: 24 };
const reassuranceItem = { display: 'flex', alignItems: 'flex-start', gap: 12 };
const legalLinks = {
  display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 20,
  maxWidth: 1280, margin: '0 auto', padding: '24px 40px 36px',
  fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: T.soft,
  borderTop: `1px solid ${T.line}`,
};
