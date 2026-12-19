import React from 'react';
import ProductVisual from './ProductVisual';
import { FREE_GIFT, getCheckoutProductById } from '../lib/products';
import { T } from '../lib/theme';
import { getDeliveryEstimate } from '../lib/deliveryEstimate';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const heading = { fontFamily: T.sans, fontSize: 18, lineHeight: '24px', fontWeight: 700, margin: 0 };

const thumbnail = {
  width: 40, height: 40, borderRadius: 6, overflow: 'hidden',
  border: `1px solid ${T.line}`, background: '#fff', boxSizing: 'border-box',
};

function itemImages(item) {
  const product = item.id === FREE_GIFT.id ? FREE_GIFT : getCheckoutProductById(item.id);
  return product?.images?.length ? product.images : item.images;
}

function DeliveryEstimate() {
  const [estimate, setEstimate] = React.useState(null);
  React.useEffect(() => {
    let timer;
    const update = () => {
      clearTimeout(timer);
      const now = new Date();
      setEstimate(getDeliveryEstimate(now));
      timer = setTimeout(update, 60_000 - now.getTime() % 60_000);
    };
    update();
    // Background tabs can throttle timers. Recompute as soon as one is shown.
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  if (!estimate) return null;
  return (
    <div style={{ borderBottom: `1px solid ${T.line}`, paddingBottom: 12 }}>
      <h2 style={heading}>Estimated delivery: {estimate.range}</h2>
      <p style={{ fontSize: 14, lineHeight: '20px', margin: '4px 0 0' }}>
        If you order in the next <strong>{estimate.countdown}</strong>
      </p>
    </div>
  );
}

export default function PayOrderRecap({ items, total, estimatedTotal, eligibleDelivery }) {
  return (
    <section aria-labelledby="pay-order-summary" style={{
      border: `1px solid ${T.line}`, borderRadius: 6, padding: 16,
      display: 'grid', gap: 12, marginTop: 24, background: '#fafafa', color: T.ink,
    }}>
      {eligibleDelivery && <DeliveryEstimate />}
      <div>
        <h2 id="pay-order-summary" style={heading}>Order summary</h2>
        <ul role="list" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 8 }}>
          {items.map(item => (
            <li key={item.id} style={{ display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr) auto', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: '20px' }}>
              <div aria-hidden="true" style={thumbnail}>
                <ProductVisual id={item.id} images={itemImages(item)} width={40} staticImage />
              </div>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.quantity} × {item.name}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{item.price === 0 ? 'Free' : currency.format(item.price * item.quantity)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, paddingTop: 12, borderTop: `1px solid ${T.line}`, ...heading }}>
        <span>{estimatedTotal ? 'Estimated order total' : 'Order total'}</span>
        <span>{currency.format(total)}</span>
      </div>
    </section>
  );
}
