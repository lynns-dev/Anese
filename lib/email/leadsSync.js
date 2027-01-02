// Keep operational leads separate; never backfill unknown marketing permission.
import {getLeads} from '../checkoutLeadsStore';
const KV_URL=process.env.KV_REST_API_URL,KV_TOKEN=process.env.KV_REST_API_TOKEN,CURSOR_KEY='email_leads_synced_at';
async function kv(path,body){const res=await fetch(KV_URL+'/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+KV_TOKEN},...(body===undefined?{}:{body})});return res.json();}
export async function syncStoreLeads(){if(!KV_URL||!KV_TOKEN)throw new Error('Lead store unavailable.');const since=Number((await kv('get/'+CURSOR_KEY)).result)||0,startedAt=Date.now();const leads=(await getLeads()).filter(l=>l.email&&new Date(l.lastSeenAt||l.firstSeenAt||0).getTime()>since);await kv('set/'+CURSOR_KEY,String(startedAt));return {checked:leads.length,subscribersSynced:0,checkoutsBackfilled:0};}
