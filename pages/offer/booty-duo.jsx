import React, { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Seo from '../../components/Seo';
import { useCart } from '../../lib/useCart';
import { fbTrack } from '../../lib/fbPixel';
import { FREE_SHIPPING_THRESHOLD, shippingFor } from '../../lib/shipping';
import { BOOTY_DUO_AD_OFFER as duo, BOOTY_DUO_AD_OFFER_PATH as path, BOOTY_DUO_AD_PERCENT_OFF as percentOff, getProductById } from '../../lib/products';
import { S, T } from '../../lib/theme';

const money = (amount) => `$${amount.toFixed(2)}`;
const scrub = getProductById('that-booty-tho');
const mask = getProductById('down-with-the-thickness');
const jarSize = '3 oz (85 g)';
const scrubBasics = 'Finely milled walnut grain buffs away rough, uneven texture. Shea, jojoba and rosehip help leave skin feeling soft after you rinse.';

export default function BootyDuoOffer() {
  const router = useRouter();
  const { add, cart, hydrated, setOpen } = useCart();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const navigating = useRef(false);

  useEffect(() => {
    fbTrack('ViewContent', { content_ids: [duo.catalogId], content_name: duo.name, content_type: 'product', value: duo.price, currency: 'USD' });
  }, []);

  const buy = async () => {
    if (!hydrated || navigating.current) return;
    navigating.current = true;
    setBusy(true);
    setError(false);
    try {
      if (!cart.some((line) => line.id === duo.id)) add(duo);
      setOpen(false);
      if (!(await router.push('/checkout'))) setError(true);
    } catch {
      setError(true);
    } finally {
      navigating.current = false;
      setBusy(false);
    }
  };

  const shipping = shippingFor(duo.price);
  const shippingNote = shipping > 0 ? `${money(shipping)} standard shipping for one Duo.` : 'Free standard shipping for one Duo.';

  return (
    <>
      <Seo title="Booty Duo | ANESE" description={duo.description} path={path} image={duo.images[0]} />
      <Head><meta name="robots" content="noindex, follow" /></Head>
      <div className="offerPage">
        <header className="offerHeader"><img src="/images/anese_logo_transparent.png" alt="Anese" width="92" height="36" /></header>
        <main>
          <section className="hero" aria-labelledby="duo-title">
            <div className="pitch">
              <p className="eyebrow">{percentOff}% off · Online offer</p>
              <h1 id="duo-title">The Booty Duo</h1>
              <p className="intro">{duo.description}</p>
              <p className="facts">Two 3 oz jars <span aria-hidden="true">·</span> Cruelty-free</p>
              <div className="price">
                <del aria-label={`Regular price ${money(duo.originalPrice)}`}>{money(duo.originalPrice)}</del>
                <strong aria-label={`Offer price ${money(duo.price)}`}>{money(duo.price)}</strong>
                <span className="badge">Save {percentOff}%</span>
              </div>
              <button type="button" onClick={buy} disabled={!hydrated || busy}>{busy ? 'Opening checkout…' : 'Get the Booty Duo'}</button>
              {error && <p role="alert">Checkout didn’t open. Please try again.</p>}
              <p className="finePrint">No code needed. {shippingNote}</p>
            </div>
            <img src={duo.images[0]} alt="The Anese Booty Duo: That Booty Tho. walnut scrub and Down with the Thickness. pink collagen mask" className="heroImage" fetchPriority="high" />
          </section>
          <section className="routine" aria-labelledby="routine-title">
            <p className="eyebrow">What’s inside · Both jars included</p>
            <h2 id="routine-title">Scrub first. Mask next.</h2>
            <div className="steps">
              <article>
                <img src={scrub.images[0]} alt={scrub.name} width="90" height="90" loading="lazy" />
                <div>
                  <p className="eyebrow">01 · Walnut body scrub</p>
                  <h3>{scrub.name}</h3>
                  <p>{scrubBasics}</p>
                  <dl className="jarDetails">
                    <dt>Size</dt>
                    <dd>{jarSize}</dd>
                    <dt>Featured ingredients</dt>
                    <dd>{scrub.ingredients}</dd>
                  </dl>
                </div>
              </article>
              <article>
                <img src={mask.images[0]} alt={mask.name} width="90" height="90" loading="lazy" />
                <div>
                  <p className="eyebrow">02 · Pink collagen mask</p>
                  <h3>{mask.name}</h3>
                  <p>{mask.description} Use it after the scrub or on its own for softer-feeling skin.</p>
                  <dl className="jarDetails">
                    <dt>Size</dt>
                    <dd>{jarSize}</dd>
                    <dt>Featured ingredient</dt>
                    <dd>Collagen</dd>
                  </dl>
                </div>
              </article>
            </div>
          </section>
          <section className="details" aria-labelledby="details-title">
            <p className="eyebrow">The shower routine</p>
            <h2 id="details-title">How to use the Duo</h2>
            <ol>
              <li><strong>Scrub in the shower.</strong> On wet skin, massage a small scoop onto your butt, thighs or hips in gentle circles, then rinse. Use the scrub 2–3 times a week.</li>
              <li><strong>Follow with the mask.</strong> Smooth on the pink collagen mask after you rinse, or use it on its own.</li>
            </ol>
            <details>
              <summary>Can I use the Duo on my thighs and hips?</summary>
              <p>Yes. Both products are made for your butt, thighs and hips.</p>
            </details>
            <details>
              <summary>How much is shipping?</summary>
              <p>{shippingNote} Standard shipping is free on orders of {money(FREE_SHIPPING_THRESHOLD)} or more.</p>
            </details>
          </section>
          <section className="lastCall" aria-labelledby="offer-title">
            <p className="eyebrow">{percentOff}% off the regular Duo price</p>
            <h2 id="offer-title">Both jars for {money(duo.price)}</h2>
            <button type="button" onClick={buy} disabled={!hydrated || busy}>{busy ? 'Opening checkout…' : 'Get the Booty Duo'}</button>
            {error && <p role="alert">Checkout didn’t open. Please try again.</p>}
            <p className="finePrint">No code needed. {shippingNote}</p>
          </section>
        </main>
        <footer><Link href="/shipping">Shipping</Link><Link href="/returns">Returns</Link><Link href="/privacy">Privacy</Link></footer>
      </div>
      <style jsx>{`
        .offerPage { color:#1c1c1b; background:#fffbf8; min-height:100vh; font-family:${T.sans}; }
        .offerHeader { display:flex; justify-content:center; padding:15px; border-bottom:1px solid #eee0dc; }
        .offerHeader img { object-fit:contain; }
        .hero { max-width:1130px; margin:auto; padding:32px; display:grid; grid-template-columns: .92fr 1.08fr; align-items:center; gap:clamp(24px,5vw,78px); }
        .heroImage { width:100%; aspect-ratio:1; object-fit:cover; display:block; border-radius:6px; background:#f1dfd8; }
        .eyebrow { margin:0 0 12px; font-family:${T.sans}; font-weight:${S.label.fontWeight}; font-size:${S.label.fontSize}px; line-height:1.4; letter-spacing:${S.label.letterSpacing}; text-transform:uppercase; color:#72453c; }
        h1,h2,h3 { margin:0; font-family:${T.serif}; }
        h1 { font-size:clamp(28px,3vw,36px); font-weight:400; line-height:.98; }
        .intro { max-width:42ch; color:#3d3330; font-size:14px; line-height:1.6; margin:18px 0; }
        .facts { color:#5f514c; font-size:14px; margin:0; }
        .facts span { margin:0 4px; }
        .price { display:flex; gap:12px; align-items:center; margin:20px 0 15px; }
        del { color:#705e58; font-size:16px; }
        .price strong { font-family:${T.sans}; font-size:20px; font-weight:600; }
        .badge { background:#ebded6; color:#56352d; border-radius:50px; padding:7px 11px; font-size:12px; font-weight:700; }
        button { display:block; width:100%; max-width:27rem; min-height:54px; border:0; border-radius:4px; padding:12px; background:#1c1c1b; color:white; font-family:${S.btnFill.fontFamily}; font-size:${S.btnFill.fontSize}px; font-weight:${S.btnFill.fontWeight}; letter-spacing:${S.btnFill.letterSpacing}; cursor:pointer; }
        button:disabled { opacity:.65; cursor:default; }
        button:focus-visible { outline:2px solid #432925; outline-offset:3px; }
        .finePrint { color:#5f514c; font-size:13px; margin:10px 0 0; }
        .routine { max-width:1130px; margin:auto; padding:33px 32px 44px; }
        h2 { font-size:${S.h2.fontSize}; font-weight:${S.h2.fontWeight}; font-style:${S.h2.fontStyle}; line-height:${S.h2.lineHeight}; letter-spacing:${S.h2.letterSpacing}; }
        .steps { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:19px; }
        article { padding:18px; background:#f4e7e0; border-radius:4px; display:grid; grid-template-columns:90px minmax(0,1fr); gap:16px; align-items:start; }
        article img { object-fit:cover; border-radius:3px; background:#edddd5; }
        h3 { font-size:21px; font-weight:400; line-height:1.1; margin:0 0 7px; }
        article p { font-size:14px; line-height:1.6; margin:0; }
        article .eyebrow { margin:0 0 5px; }
        .jarDetails { border-top:1px solid #e6d5cd; margin:12px 0 0; padding-top:9px; }
        .jarDetails dt,.jarDetails dd { font-size:13px; line-height:1.5; }
        .jarDetails dt { font-weight:600; }
        .jarDetails dd { margin:2px 0 0; }
        .jarDetails dd + dt { margin-top:7px; }
        .details { max-width:1130px; margin:auto; padding:28px 32px 44px; border-top:1px solid #eee0dc; }
        .details ol { margin:20px 0; padding-left:22px; max-width:68ch; }
        .details li,.details details p { font-size:14px; line-height:1.6; }
        .details li + li { margin-top:9px; }
        .details strong { font-size:inherit; }
        details { max-width:68ch; border-top:1px solid #eee0dc; }
        details:last-child { border-bottom:1px solid #eee0dc; }
        details summary { cursor:pointer; padding:13px 0; font-family:${T.serif}; font-size:20px; font-weight:400; line-height:1.2; }
        details summary:focus-visible { outline:2px solid #432925; outline-offset:3px; }
        details p { margin:0 0 13px; }
        .lastCall { padding:44px 18px; text-align:center; background:#f4e7e0; }
        .lastCall button { margin:20px auto 0; }
        footer { display:flex; flex-wrap:wrap; justify-content:center; gap:18px; border-top:1px solid #eee0dc; padding:19px 24px; font-size:13px; }
        @media (max-width:700px) {
          .offerHeader { padding:9px; }
          .hero { display:flex; flex-direction:column; padding:16px 18px 12px; align-items:stretch; gap:19px; }
          .heroImage { aspect-ratio:1.38; object-fit:contain; }
          .pitch { order:1; }
          .intro { margin:9px 0; }
          .price { margin:10px 0; }
          .routine,.details { padding:28px 18px; }
          .steps { grid-template-columns:1fr; }
          article { padding:14px; grid-template-columns:72px minmax(0,1fr); gap:12px; }
          article img { width:72px; height:72px; }
        }
        @media (max-width:680px) { h1 { font-size:26px; } }
      `}</style>
    </>
  );
}
