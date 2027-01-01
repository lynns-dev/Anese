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
  const style = settings ? {padding:'12px 0'} : {padding:'8px 16px',borderBottom:'1px solid #d5cec4',background:'#fffaf3',color:'#26221f',fontSize:13,lineHeight:1.45};
  const choiceStyle = {flex:'1 1 0',minWidth:88,minHeight:36,padding:'7px 12px',border:'1px solid #756e68',borderRadius:4,background:'#fff',color:'#26221f',font:'inherit',fontWeight:600,cursor:busy?'wait':'pointer'};
  return <aside aria-label="Advertising privacy preferences" style={style}>
    <div style={{maxWidth:1200,margin:'0 auto',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 16px'}}>
      <div style={{flex:'1 1 280px'}}>
        <strong>Advertising privacy</strong>{' '}
        <span>Optional Meta advertising measurement can use your shopping events and hashed email when provided. Shopping works either way. <Link href="/privacy" style={{color:'inherit',textDecoration:'underline'}}>Privacy policy</Link>.</span>
        {settings && <p>Current choice: {decision === 'granted' ? 'Allowed' : 'Off'}.</p>}
      </div>
      <div style={{display:'flex',flex:'0 1 220px',gap:8}}>
        <button type="button" style={choiceStyle} disabled={busy || blocked()} onClick={() => choose(true)}>Allow</button>
        <button type="button" style={choiceStyle} disabled={busy} onClick={() => choose(false)}>Keep off</button>
      </div>
    </div>
    {blocked() && <p>Your browser privacy signal keeps advertising off.</p>}
    {notice && <p role="status">{notice}</p>}
  </aside>;
}
