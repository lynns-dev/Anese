import React from 'react';
import Link from 'next/link';
import {browserAdsMode,updateAdsPreference,clearBrowserAdsGrant,viewAdsDeclined} from '../lib/metaStorefront';
import { revokePixelIdentity } from '../lib/fbPixel';
const consentCookie = () => (typeof document !== 'undefined' ? document.cookie : '');
function blocked() {
  return typeof navigator !== 'undefined' && viewAdsDeclined('', navigator.globalPrivacyControl, navigator.doNotTrack);
}
export default function AdsPreferences({ settings = false }) {
  const [decision,setDecision] = React.useState(null);
  const [busy,setBusy] = React.useState(false);
  const [notice,setNotice] = React.useState('');
  React.useEffect(()=>{
    const update=()=>setDecision(browserAdsMode());update();
    window.addEventListener('anese-ads-preference',update);updateAdsPreference();
    return ()=>window.removeEventListener('anese-ads-preference',update);
  },[]);
  const choose=async allow=>{
    setBusy(true);setNotice('');
    if(!allow){clearBrowserAdsGrant();revokePixelIdentity();document.cookie='anese_ads_block=1; Path=/; Max-Age=7776000; Secure; SameSite=Lax';}
    const result=await updateAdsPreference(allow?'allow':'deny');setDecision(result.mode);
    if(result.failed)setNotice('Preference service unavailable. Advertising stays off in this browser; retry to confirm your choice.');
    setBusy(false);
  };
  if(!settings)return null;
  const style = settings ? {padding:'12px 0'} : {padding:'8px 16px',borderBottom:'1px solid #d5cec4',background:'#fffaf3',color:'#26221f',fontSize:13,lineHeight:1.45};
  const choiceStyle = {flex:'1 1 0',minWidth:88,minHeight:36,padding:'7px 12px',border:'1px solid #756e68',borderRadius:4,background:'#fff',color:'#26221f',font:'inherit',fontWeight:600,cursor:busy?'wait':'pointer'};
  return <aside aria-label="Advertising privacy preferences" style={style}>
    <div style={{maxWidth:1200,margin:'0 auto',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 16px'}}>
      <div style={{flex:'1 1 280px'}}>
        <strong>Advertising privacy</strong>{' '}
        <span>Optional Meta advertising measurement can use shopping events, browser identifiers and hashed contact or coarse shipping information when available. Shopping works either way. <Link href="/privacy" style={{color:'inherit',textDecoration:'underline'}}>Privacy policy</Link>.</span>
        {settings && <p>Current status: {decision==='explicit'?'Allowed by your choice':decision==='regional'?'On under regional privacy settings; you can opt out':'Off'}.</p>}
      </div>
      <div style={{display:'flex',flex:'0 1 340px',gap:8}}>
        <button type="button" style={choiceStyle} disabled={busy || blocked()} onClick={() => choose(true)}>Allow</button>
        <button type="button" style={choiceStyle} disabled={busy} onClick={() => choose(false)}>Do not sell or share</button>
      </div>
    </div>
    {blocked() && <p>Your browser privacy signal keeps advertising off.</p>}
    {notice && <p role="status">{notice}</p>}
  </aside>;
}
