import React, { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Seo from '../../components/Seo';
import { useCart } from '../../lib/useCart';
import { fbTrack } from '../../lib/fbPixel';
import { shippingFor } from '../../lib/shipping';
import { BOOTY_DUO_AD_OFFER as duo, BOOTY_DUO_AD_OFFER_PATH as path, BOOTY_DUO_AD_PERCENT_OFF as percentOff } from '../../lib/products';

const money = (amount) => `$${amount.toFixed(2)}`;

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
              <p className="intro">A walnut scrub and a pink collagen mask. Two steps for softer-feeling skin.</p>
              <div className="price">
                <del aria-label={`Regular price ${money(duo.originalPrice)}`}>{money(duo.originalPrice)}</del>
                <strong aria-label={`Offer price ${money(duo.price)}`}>{money(duo.price)}</strong>
                <span className="badge">Save {percentOff}%</span>
              </div>
              <button type="button" onClick={buy} disabled={!hydrated || busy}>{busy ? 'Opening checkout…' : 'Get the Booty Duo'}</button>
              {error && <p role="alert">Checkout didn’t open. Please try again.</p>}
              <p className="finePrint">No code needed.{shipping > 0 ? ` ${money(shipping)} standard shipping for one Duo.` : ' Free standard shipping for one Duo.'}</p>
            </div>
            <img src={duo.images[0]} alt="The Anese Booty Duo: That Booty Tho. walnut scrub and Down with the Thickness. pink collagen mask" className="heroImage" fetchPriority="high" />
          </section>
          <section className="routine" aria-labelledby="routine-title">
            <p className="eyebrow">Both jars included</p>
            <h2 id="routine-title">Scrub first. Mask next.</h2>
            <div className="steps">
              <article><h3>01 · That Booty Tho.</h3><p>Gently buff away rough texture with the walnut-grain scrub, then rinse.</p></article>
              <article><h3>02 · Down with the Thickness.</h3><p>Follow with the pink collagen booty mask to leave skin feeling soft.</p></article>
            </div>
          </section>
        </main>
        <footer><Link href="/shipping">Shipping</Link><Link href="/returns">Returns</Link><Link href="/privacy">Privacy</Link></footer>
      </div>
      <style jsx>{`
        .offerPage { color:#1c1c1b; background:#fffbf8; min-height:100vh; }
        .offerHeader { display:flex; justify-content:center; padding:15px; border-bottom:1px solid #eee0dc; }
        .offerHeader img { object-fit:contain; }
        .hero { max-width:1130px; margin:auto; padding:32px; display:grid; grid-template-columns: .92fr 1.08fr; align-items:center; gap:clamp(24px,5vw,78px); }
        .heroImage { width:100%; aspect-ratio:1; object-fit:cover; display:block; border-radius:6px; background:#f1dfd8; }
        .eyebrow { margin:0 0 12px; font:650 11px/1.4 Inter, sans-serif; letter-spacing:.17em; text-transform:uppercase; color:#72453c; }
        h1,h2 { margin:0; font:500 clamp(42px,6.7vw,80px)/.99 'Source Serif 4', Georgia,serif; letter-spacing:-.047em; }
        .intro { max-width:32ch; color:#3d3330; font-size:17px; line-height:1.55; margin:18px 0; }
        .price { display:flex; gap:12px; align-items:center; margin:20px 0 15px; }
        del { color:#705e58; font-size:16px; }
        strong { font-size:clamp(23px,4vw,31px); }
        .badge { background:#ebded6; color:#56352d; border-radius:50px; padding:7px 11px; font-size:12px; font-weight:700; }
        button { display:block; width:100%; max-width:27rem; min-height:54px; border:0; border-radius:4px; padding:12px; background:#1c1c1b; color:white; font:650 16px Inter, sans-serif; cursor:pointer; }
        button:disabled { opacity:.65; cursor:default; }
        button:focus-visible { outline:2px solid #432925; outline-offset:3px; }
        .finePrint { color:#5f514c; font-size:13px; margin:10px 0 0; }
        .routine { max-width:1130px; margin:auto; padding:33px 32px 44px; }
        h2 { font-size:clamp(30px,5vw,45px); }
        .steps { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:19px; }
        article { padding:18px; background:#f4e7e0; border-radius:4px; }
        h3 { font-size:15px; margin:0 0 7px; }
        article p { font-size:14px; line-height:1.5; margin:0; }
        footer { display:flex; flex-wrap:wrap; justify-content:center; gap:18px; border-top:1px solid #eee0dc; padding:19px 24px; font-size:13px; }
        @media (max-width:700px) {
          .offerHeader { padding:9px; }
          .hero { display:flex; flex-direction:column; padding:16px 18px 12px; align-items:stretch; gap:19px; }
          .heroImage { aspect-ratio:1.38; object-fit:contain; }
          .pitch { order:1; }
          .intro { font-size:15px; margin:9px 0; }
          .price { margin:10px 0; }
          .routine { padding:28px 18px; }
          .steps { grid-template-columns:1fr; }
        }
      `}</style>
    </>
  );
}
