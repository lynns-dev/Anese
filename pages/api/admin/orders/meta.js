// Admin's per-order "Send to Meta" button: sends this order's Purchase to
// Meta now (lib/metaPurchase.js) and saves the outcome on the order.
//
// - Order Meta hasn't accepted yet: resent with its own saved event id and
//   match data — the same send the hourly retry would make.
// - Legacy records without recorded advertising consent remain ineligible.
// - Order Meta already has: only resent when asked ("Resend",
//   { resend: true }), with the same event id and order_id it was first
//   sent with, so Meta treats it as the same Purchase rather than a second
//   one.
//
// Meta only accepts purchases up to 7 days old; older ones come back with
// Meta's error, shown on the order.

import { getOrders, dateKeysForRange, updateOrderStatus } from '../../../../lib/analyticsStore';
import { sendOrderPurchase } from '../../../../lib/metaPurchase';

export default async function handler(req,res){
  if(process.env.VERCEL_ENV!=='production')return res.status(403).json({error:'Meta resend disabled outside production.'});
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const { orderId, resend } = req.body || {};
    if (!orderId) return res.status(400).json({ error: 'Missing order id' });

    const orders = (await Promise.all(dateKeysForRange('45d').map((key) => getOrders(key)))).flat();
    const order = orders.find((o) => o.id === orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if(order.status!=='paid')return res.status(409).json({error:'Order is not paid; no event sent.'});
    if (order.meta?.sent && !resend) return res.status(200).json({ order });

    if (!order.meta?.adsGrant || order.meta.privacySkipped) return res.status(409).json({error:'No eligible recorded advertising permission.'});
    const meta = await sendOrderPurchase(order, order.meta);
    const updated = await updateOrderStatus(orderId, { meta });
    if (!meta.sent) return res.status(502).json({ error: meta.lastError || 'Meta did not accept it.', order: updated || { ...order, meta } });
    return res.status(200).json({ order: updated || { ...order, meta } });
  } catch (err) {
    console.error('Send order to Meta failed:', err);
    return res.status(500).json({ error: err.message });
  }
}
