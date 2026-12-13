import React from 'react';
import { loadStripe } from './StripeCheckoutButton';
import { exposedExperiments } from '../lib/experiments';
import { paymentFetch } from '../lib/paymentFetch';
import { T } from '../lib/theme';
import { canConfirmWalletShipping } from '../lib/stripeExpressCheckout';

export default function ExpressStripeCheckout({ amount, items, discountCode, freeShipping, getContext, disabled, onBusy, onAvailable, onSettled }) {
  const [available, setAvailable] = React.useState(false);
  const [error, setError] = React.useState('');
  const mount = React.useRef(null);
  const latest = React.useRef(null);
  const key = JSON.stringify([amount, items.map(i => [i.id, i.quantity, i.price]), discountCode, freeShipping]);
  latest.current = { key, amount, items, discountCode, freeShipping, getContext, disabled, onBusy, onAvailable, onSettled };

  React.useEffect(() => {
    const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    const order = latest.current;
    if (!pk || process.env.NEXT_PUBLIC_STRIPE_EXPRESS_EARLY_ENABLED === 'false' ||
        !order.items.length || !Number.isFinite(order.amount) || order.amount <= 0) {
      order.onSettled?.();
      return;
    }
    let closed = false;
    let confirming = false;
    let express;
    let stopWatchingLayout = () => {};
    setAvailable(false);
    setError('');
    order.onAvailable?.(false);

    const settled = shown => {
      if (closed || latest.current.key !== key) return;
      setAvailable(shown);
      latest.current.onAvailable?.(shown);
      latest.current.onSettled?.();
    };

    async function initialize() {
      const [Stripe, data] = await Promise.all([
        loadStripe(),
        paymentFetch('/api/stripe/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...order.getContext(), checkoutFlow: 'express', amount: order.amount,
              items: order.items, discountCode: order.discountCode, freeShipping: order.freeShipping,
              shippingProtection: 0, experiments: exposedExperiments(),
              experimentDevice: window.matchMedia('(max-width: 760px)').matches ? 'mobile' : 'desktop',
            }),
        }),
      ]);
      if (closed || latest.current.key !== key) return;
      if (!data.ok) { settled(false); return; }
      const { clientSecret } = await data.json();
      if (closed || !mount.current || latest.current.key !== key) return;
      if (!clientSecret) { settled(false); return; }
      const sdk = Stripe(pk).initCheckoutElementsSdk({ clientSecret });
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
      stopWatchingLayout();
      express?.destroy();
      if (confirming) order.onBusy?.(false);
    };
  }, [key]);

  // Stripe measures the host as it decides which buttons fit. Keep the
  // pending mount measurable on cold loads without showing an empty row.
  return <div style={{ position: 'relative' }}><section aria-label="Express checkout" aria-hidden={!available}
    style={available ? { marginBottom: 20 } : { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, pointerEvents: 'none' }}>
    <p style={{ fontSize: 12, color: T.soft, textAlign: 'center', margin: '0 0 10px' }}>Express checkout</p>
    <div ref={mount} style={{ minHeight: 48 }} />
    {error && <p role="alert" style={{ margin: '8px 0', color: '#a13d2b' }}>{error}</p>}
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, color: T.soft, fontSize: 12 }}>
      <span style={{ flex: 1, height: 1, background: T.line }} /><span>OR</span><span style={{ flex: 1, height: 1, background: T.line }} />
    </div>
  </section></div>;
}
