import React from 'react';
import Link from 'next/link';
import { browserAdsGrant, viewAdsDeclined } from '../lib/metaStorefront';
import { revokePixelIdentity } from '../lib/fbPixel';
const consentCookie = () => (typeof document !== 'undefined' ? document.cookie : '');
function blocked() {
  return typeof navigator !== 'undefined' && viewAdsDeclined('', navigator.globalPrivacyControl, navigator.doNotTrack);
}
export default function AdsPreferences({ settings = false }) {
  const [decision,setDecision] = React.useState(null);
  const [busy,setBusy] = React.useState(false);
  const [notice,setNotice] = React.useState('');
  React.useEffect(() => {
    const update = () => setDecision(blocked() || /(?:^|;\s*)anese_ads_consent=denied(?:;|$)/.test(consentCookie()) || /(?:^|;\s*)anese_ads_block=1(?:;|$)/.test(consentCookie()) ? 'denied' : browserAdsGrant() ? 'granted' : 'unknown');
    update();
    window.addEventListener('anese-ads-preference',update);
    if ((blocked() || /(?:^|;\s*)anese_ads_block=1(?:;|$)/.test(consentCookie())) && /(?:^|;\s*)anese_ads_consent=granted\./.test(consentCookie())) {
      revokePixelIdentity();
      // GPC/DNT wins; send a preference-only request to revoke the old grant.
      fetch('/api/meta/ads-preference',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({allow:false}),keepalive:true}).then(update).catch(()=>{});
    }
    return () => window.removeEventListener('anese-ads-preference',update);
  }, []);
  const choose = async allow => {
    setBusy(true); setNotice('');
    if (!allow) revokePixelIdentity();
    try {
      const r = await fetch('/api/meta/ads-preference',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({allow})});
      const result = await r.json();
      if (!r.ok) setNotice('Preference service unavailable. This browser keeps advertising off. Please retry to confirm the preference on the server.');
      setDecision(result.allowed ? 'granted' : 'denied');
    } catch {
      setNotice('Preference service unavailable. This browser keeps advertising off. Please retry to confirm the preference on the server.');
      // Fail locally closed if revocation could not reach the server.
      if (!allow) document.cookie = 'anese_ads_block=1; Path=/; Max-Age=7776000; Secure; SameSite=Lax';
      setDecision('denied');
    } finally {
      window.dispatchEvent(new Event('anese-ads-preference'));
      setBusy(false);
    }
  };
  if (!settings && (decision === null || decision !== 'unknown') && !notice) return null;
  const style = settings ? {} : {position:'fixed',bottom:14,left:14,maxWidth:320,zIndex:9000,padding:14,
    background:'#fffaf3',border:'1px solid #bbb',borderRadius:8,boxShadow:'0 2px 14px #0001',fontSize:13};
  return <aside aria-label="Advertising privacy preferences" style={style}>
    <strong>Advertising privacy</strong>
    <p>Optional Meta advertising measurement can use your shopping events and hashed email when provided. Shopping works either way. <Link href="/privacy">Privacy policy</Link>.</p>
    {settings && <p>Current choice: {decision === 'granted' ? 'Allowed' : 'Off'}.</p>}
    <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
      <button type="button" disabled={busy || blocked()} onClick={() => choose(true)}>Allow</button>
      <button type="button" disabled={busy} onClick={() => choose(false)}>Keep off</button>
    </div>
    {blocked() && <p>Your browser privacy signal keeps advertising off.</p>}
    {notice && <p role="status">{notice}</p>}
  </aside>;
}
