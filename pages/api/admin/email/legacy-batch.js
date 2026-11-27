import crypto from 'crypto';
import { getSubscribers, stageLegacyBatch } from '../../../../lib/email/subscribersStore';
import { isPlaceholderRecipient } from '../../../../lib/email/recipientValidation';
import { getSettings } from '../../../../lib/email/settingsStore';
import { renderEmailHtml } from '../../../../lib/email/emailBlocks';
import { personalizeSendHtml } from '../../../../lib/email/emailLinks';
import { sendEmail } from '../../../../lib/email/resendEmail';
import { findPromo } from '../../../../lib/promos';
const PREFIX='email:legacy-batch:';
async function kv(command) {
 const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:`Bearer ${process.env.KV_REST_API_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(command)});
 const d=await r.json();if(!r.ok||d.error)throw new Error('Batch storage unavailable');return d.result;
}
const body='<h1>Black Friday is here.</h1><p>A little something for your body-care ritual.</p><p>Take <strong>20% off sitewide</strong> with code <strong>BLACKFRIDAY20</strong>.</p><p><a href="https://aneseskin.com/shop">Shop Anese →</a></p><p>You’re receiving this because you previously subscribed to Anese.</p>';
export default async function handler(req,res) {
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).end();
 let lock; let acquired=false;
 try {
  if(req.headers.origin && new URL(req.headers.origin).hostname!==req.headers.host?.split(':')[0])return res.status(403).json({error:'Origin mismatch'});
  const {action,id}=req.body||{};
  if(action==='prepare') {
   const rows=req.body.recipients;
   if(!Array.isArray(rows)||!rows.length||rows.length>100)throw new Error('Choose 1–100 reviewed contacts.');
   const emails=rows.map(r=>String(r.email||'').trim().toLowerCase());
   if(new Set(emails).size!==emails.length||emails.some(e=>!/^\S+@[^\s@]+\.[^\s@]+$/.test(e)||isPlaceholderRecipient(e)))throw new Error('List contains duplicate or invalid email addresses.');
   const batchId=crypto.createHash('sha256').update('anese-blackfriday-2026:'+emails.sort().join('\n')).digest('hex');
   const prior=await kv(['GET',PREFIX+batchId]);if(prior)return res.json({batch:JSON.parse(prior)});
   const settings=await getSettings();
   if(!settings.physicalAddress||!settings.senderEmail)throw new Error('Complete sender email and physical mailing address in Settings first.');
   if(!findPromo('BLACKFRIDAY20'))throw new Error('The Black Friday promotion is not active.');
   const eligible=await stageLegacyBatch(rows);
   const batch={id:batchId,subject:'Black Friday is here: 20% off Anese',createdAt:Date.now(),inputCount:rows.length,skipped:rows.length-eligible.length,recipients:eligible.map(email=>({email,status:'pending'}))};
   await kv(['SET',PREFIX+batchId,JSON.stringify(batch)]);return res.json({batch});
  }
  if(!/^[a-f0-9]{64}$/.test(id||''))throw new Error('Invalid batch');
  const raw=await kv(['GET',PREFIX+id]);if(!raw)throw new Error('Batch not found');
  const batch=JSON.parse(raw);
  if(action==='status')return res.json({batch});
  if(action!=='send-next')throw new Error('Invalid action');
  lock=PREFIX+id+':lock';if(!await kv(['SET',lock,'1','NX','EX',120]))return res.status(409).json({error:'Batch already in progress'});
  acquired=true;
  const current=JSON.parse(await kv(['GET',PREFIX+id]));
  const row=current.recipients.find(r=>r.status==='pending');
  if(!row)return res.json({batch:current,done:true});
  if(!findPromo('BLACKFRIDAY20'))throw new Error('Black Friday promotion ended; batch stopped.');
  const sub=(await getSubscribers()).find(s=>s.email===row.email);
  if(!sub||sub.status!=='subscribed'){row.status='suppressed';}
  else {
   // Persist before the provider call. Unknown outcomes are never retried blindly.
   row.status='sending';await kv(['SET',PREFIX+id,JSON.stringify(current)]);
   try {
    const settings=await getSettings();
    const html=personalizeSendHtml(renderEmailHtml(body,settings),'',crypto.randomUUID(),`https://aneseskin.com/api/email/unsubscribe?token=${sub.unsubToken}`);
    const sent=await sendEmail({to:sub.email,subject:current.subject,html,unsubToken:sub.unsubToken,idempotencyKey:`${id}:${crypto.createHash('sha256').update(sub.email).digest('hex')}`});
    row.status='accepted';row.providerId=sent.id;row.sentAt=Date.now();
   }catch(error){row.status='failed';row.error='Provider send failed; review before retrying.';}
  }
  await kv(['SET',PREFIX+id,JSON.stringify(current)]);
  return res.json({batch:current,done:!current.recipients.some(r=>r.status==='pending')});
 }catch(error){return res.status(400).json({error:error.message});}
 finally{if(acquired&&lock)await kv(['DEL',lock]).catch(()=>{});}
}
