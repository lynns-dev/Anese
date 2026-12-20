import React from 'react';
import { loadStripe } from './StripeCheckoutButton';
import { exposedExperiments } from '../lib/experiments';
import { paymentFetch } from '../lib/paymentFetch';
import { T } from '../lib/theme';
import { canConfirmWalletShipping } from '../lib/stripeExpressCheckout';

const HIDE_LOADING_AFTER_MS = 12000;
const pendingElement = { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, pointerEvents: 'none' };

export default function ExpressStripeCheckout({ amount, items, discountCode, freeShipping, getContext, disabled, onBusy, onAvailable, onSettled }) {
  const [display, setDisplay] = React.useState(null);
  const [error, setError] = React.useState('');
  const mount = React.useRef(null);
  const latest = React.useRef(null);
  const key = JSON.stringify([amount, items.map(i => [i.id, i.quantity, i.price]), discountCode, freeShipping]);
  const enabled = Boolean(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY &&
    process.env.NEXT_PUBLIC_STRIPE_EXPRESS_EARLY_ENABLED !== 'false' &&
    items.length && Number.isFinite(amount) && amount > 0);
  const startup = !enabled ? 'unavailable' : display?.key === key ? display.startup : 'loading';
  const available = startup === 'ready';
  const loading = startup === 'loading';
  latest.current = { key, amount, items, discountCode, freeShipping, getContext, disabled, onBusy, onAvailable, onSettled };

  React.useEffect(() => {
    const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    const order = latest.current;
    if (!enabled) {
      order.onSettled?.();
      return;
    }
    let closed = false;
    let confirming = false;
    let express;
    let stopWatchingLayout = () => {};
    setDisplay({ key, startup: 'loading' });
    setError('');
    order.onAvailable?.(false);

    const settled = shown => {
      if (closed || latest.current.key !== key) return;
      clearTimeout(loadingDeadline);
      setDisplay({ key, startup: shown ? 'ready' : 'unavailable' });
      latest.current.onAvailable?.(shown);
      latest.current.onSettled?.();
    };

    // Stop showing placeholders if startup stalls without killing Stripe.
    // An eligible wallet may still appear if the existing frame is late.
    const loadingDeadline = setTimeout(() => settled(false), HIDE_LOADING_AFTER_MS);

    async function initialize() {
      const [Stripe, data] = await Promise.all([
        loadStripe(),
        paymentFetch('/api/stripe/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...order.getContext(), checkoutFlow: 'express', stripeAccountRouting: 1, amount: order.amount,
              items: order.items, discountCode: order.discountCode, freeShipping: order.freeShipping,
              shippingProtection: 0, experiments: exposedExperiments(),
              experimentDevice: window.matchMedia('(max-width: 760px)').matches ? 'mobile' : 'desktop',
            }),
        }),
      ]);
      if (closed || latest.current.key !== key) return;
      if (!data.ok) { settled(false); return; }
      const { clientSecret, publishableKey } = await data.json();
      if (closed || !mount.current || latest.current.key !== key) return;
      if (!clientSecret) { settled(false); return; }
      const sdk = Stripe(publishableKey || pk).initCheckoutElementsSdk({ clientSecret });
      const actionsReady = sdk.loadActions();
      express = sdk.createExpressCheckoutElement({ buttonHeight: 48, layout: { maxColumns: 3, maxRows: 2 } });
      const current = () => !closed && latest.current.key === key;
      let actionsLoaded = false;
      let methodsAvailable = false;
      let shown = false;
      let loadFailed = false;
      let observedFrame;
      let sizeObserver;
      let mountObserver;

      stopWatchingLayout = () => {
        sizeObserver?.disconnect();
        mountObserver?.disconnect();
        observedFrame = sizeObserver = mountObserver = undefined;
      };

      const checkLayout = () => {
        if (!current() || !methodsAvailable || shown || loadFailed) return;
        const frame = mount.current?.querySelector('iframe[title="Secure express checkout frame"]') || mount.current?.querySelector('iframe');
        if (frame !== observedFrame) {
          if (observedFrame) sizeObserver?.unobserve(observedFrame);
          observedFrame = frame;
          if (frame) sizeObserver?.observe(frame);
        }
        if (actionsLoaded && frame?.getBoundingClientRect().height >= 24) {
          shown = true;
          stopWatchingLayout();
          settled(true);
        }
      };

      const fail = () => {
        loadFailed = true;
        stopWatchingLayout();
        settled(false);
      };

      express.on('ready', event => {
        if (!current() || loadFailed) return;
        methodsAvailable = Object.values(event.availablePaymentMethods || {}).some(value => value === true);
        if (!methodsAvailable) {
          shown = false;
          stopWatchingLayout();
          settled(false);
          return;
        }
        // Stripe can report wallet eligibility while its cross-origin iframe
        // is still 8px tall. Keep this Session and reveal after the frame
        // actually grows, even if that happens well after the ready event.
        if (!shown && !sizeObserver && mount.current) {
          sizeObserver = new ResizeObserver(checkLayout);
          sizeObserver.observe(mount.current);
          mountObserver = new MutationObserver(checkLayout);
          mountObserver.observe(mount.current, { childList: true, subtree: true });
        }
        checkLayout();
      });
      express.on('loaderror', fail);
      express.on('confirm', async event => {
        if (closed || confirming || latest.current.disabled || latest.current.key !== key) {
          event.paymentFailed?.({ reason: 'fail' });
          return;
        }
        if (!canConfirmWalletShipping(event)) {
          event.paymentFailed?.({ reason: 'invalid_shipping_address', message: 'Check the delivery address saved in your wallet, or pay by card.' });
          setError('Check the delivery address saved in your wallet, or pay by card.');
          return;
        }
        confirming = true;
        setError('');
        latest.current.onBusy?.(true);
        try {
          const loaded = await actionsReady;
          if (closed || latest.current.key !== key || loaded.type !== 'success') {
            event.paymentFailed?.({ reason: 'fail' });
            return;
          }
          const result = await loaded.actions.confirm({ expressCheckoutConfirmEvent: event });
          if (result.type === 'error') throw new Error(result.error.message);
          if (result.type !== 'success' || !result.session?.id) throw new Error('Could not verify this payment. Check your wallet before trying again.');
          window.location.assign(`/stripe-return?session_id=${encodeURIComponent(result.session.id)}`);
        } catch (err) {
          event.paymentFailed?.({ reason: 'fail' });
          if (!closed) setError(err.message || 'Express payment did not complete. Please try again or pay by card.');
        } finally {
          confirming = false;
          if (!closed) latest.current.onBusy?.(false);
        }
      });
      // Start the frame while Stripe prepares its confirmation actions.
      try {
        express.mount(mount.current);
      } finally {
        const loaded = await actionsReady;
        if (loaded.type === 'success') {
          actionsLoaded = true;
          checkLayout();
        } else {
          fail();
        }
      }
    }

    initialize().catch(() => {
      stopWatchingLayout();
      settled(false);
    });
    return () => {
      closed = true;
      clearTimeout(loadingDeadline);
      stopWatchingLayout();
      express?.destroy();
      if (confirming) order.onBusy?.(false);
    };
  }, [key, enabled]);

  // The real Stripe mount stays measurable underneath the placeholders.
  // Reserve the same row for the skeleton and the eventual wallet buttons.
  const visible = available || loading;
  return <div style={{ position: 'relative' }}><section aria-label="Express checkout" aria-hidden={!visible} aria-busy={loading || undefined}
    style={visible ? { marginBottom: 24 } : pendingElement}>
    <p style={{ fontSize: 18, fontWeight: 700, lineHeight: '24px', color: T.ink, textAlign: 'center', margin: '0 0 12px' }}>
      {loading ? <span role="status">Loading express checkout…</span> : 'Express checkout'}
    </p>
    <div style={{ position: 'relative' }}>
      {loading && <div className="express-skeleton" aria-hidden="true"><span /><span /></div>}
      <div ref={mount} aria-hidden={!available} style={available ? { minHeight: 56 } : { ...pendingElement, minHeight: 56 }} />
    </div>
    {error && <p role="alert" style={{ margin: '8px 0', color: '#a13d2b' }}>{error}</p>}
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12, color: T.soft, fontSize: 12 }}>
      <span style={{ flex: 1, height: 1, background: T.line }} /><span>OR</span><span style={{ flex: 1, height: 1, background: T.line }} />
    </div>
    <style jsx>{`
      .express-skeleton {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: center;
        gap: 8px;
        height: 56px;
      }
      .express-skeleton span {
        height: 48px;
        border-radius: 6px;
        background: #dedede;
        animation: anese-express-pulse 1.5s ease-in-out infinite alternate;
      }
      @keyframes anese-express-pulse {
        from { opacity: 0.58; }
        to { opacity: 1; }
      }
      @media (prefers-reduced-motion: reduce) {
        .express-skeleton span { animation: none; }
      }
    `}</style>
  </section></div>;
}
