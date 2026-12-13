import React from 'react';
import Link from 'next/link';
import Header from '../components/Header';
import Marquee from '../components/Marquee';
import Footer from '../components/Footer';
import { useCart } from '../lib/useCart';
import { fbTrack } from '../lib/fbPixel';
import { T, S } from '../lib/theme';
import { trackCart } from '../lib/cartTracking';

export default function SuccessPage() {
  const { clear } = useCart();

  React.useEffect(() => {
    // checkout.jsx only navigates here after a Bankful charge has already
    // been approved and fulfilled server-side, so a purchase record being
    // present is enough on its own — no processor-specific status to check.
    const raw = sessionStorage.getItem('anese-purchase');
    sessionStorage.removeItem('anese-purchase');
    if (!raw) return;
    let purchase = null;
    try { purchase = JSON.parse(raw); } catch { /* ignore */ }
    trackCart('purchased', { subtotal: Number(purchase?.amount) || undefined });
    clear();
    try {
      if (!purchase) throw new Error('no purchase');
      // The new Stripe path always lands on the same storefront host;
      // ignore query/hash and never fire a second browser event on return.
      const key = purchase.eventSourceUrl && purchase.eventId ? 'anese-meta-purchase:' + purchase.eventId : null;
      if (key) {
        const source = new URL(purchase.eventSourceUrl);
        if (window.location.origin !== source.origin || window.location.pathname !== source.pathname ||
            typeof window.fbq !== 'function' || sessionStorage.getItem(key)) return;
      }
      fbTrack('Purchase', {
        content_ids: purchase.contentIds,
        content_type: 'product',
        contents: purchase.contents,
        num_items: purchase.contents?.reduce((sum, i) => sum + i.quantity, 0),
        order_id: purchase.orderId,
        value: purchase.amount,
        currency: 'USD',
      }, purchase.eventId);
      if (key) sessionStorage.setItem(key, '1');
    } catch {
      // malformed sessionStorage value — nothing to track
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <Header cartCount={0} onCartClick={() => {}} />
      <section style={{ maxWidth: 640, margin: '0 auto', padding: '120px 40px', textAlign: 'center' }}>
        <p style={S.label}>Thank you</p>
        <h1 style={{ fontFamily: T.serif, fontWeight: 300, fontSize: 'clamp(28px,3vw,36px)', margin: '16px 0 20px' }}>Your order's in. <span style={S.it}>Your butt has been notified.</span></h1>
        <p style={{ color: T.soft, fontSize: 16, marginBottom: 34 }}>We’ve received your order and it usually ships within 1 business day. Questions in the meantime? We actually like them.</p>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/rituals" style={S.btnOutline}>Plan your first shower ritual</Link>
          <Link href="/" style={S.btnOutline}>Return home</Link>
        </div>
      </section>
      <Marquee />
      <Footer />
    </div>
  );
}
