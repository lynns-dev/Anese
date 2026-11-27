export const BATCH_PREFIX='email:legacy-batch:';
export async function batchKV(command){
 const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:`Bearer ${process.env.KV_REST_API_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(command)});const d=await r.json();if(!r.ok||d.error)throw Error('Batch storage unavailable');return d.result;
}
export async function listBatches(){
 let cursor='0',keys=[];
 do{const result=await batchKV(['SCAN',cursor,'MATCH',BATCH_PREFIX+'*','COUNT',100]);cursor=String(result[0]);keys.push(...result[1].filter(k=>/^email:legacy-batch:[a-f0-9]{64}$/.test(k)));}while(cursor!=='0'&&keys.length<1000);
 const batches=await Promise.all(keys.map(async k=>JSON.parse(await batchKV(['GET',k]))));
 return batches.filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt);
}
export async function trackBatchEvent(providerId,type){
 if(!/^[a-zA-Z0-9_-]{8,100}$/.test(providerId||''))return;
 const mapping=await batchKV(['GET','email:batch-provider:'+providerId]);if(!mapping)return;
 // Separate flags are monotonic and don't overwrite simultaneous send progress.
 await batchKV(['HSET','email:batch-events:'+mapping,providerId+':'+type,String(Date.now())]);
}
export async function batchWithEvents(batch){
 const flat=await batchKV(['HGETALL','email:batch-events:'+batch.id])||[];
 const flags=new Set(flat.filter((_,i)=>i%2===0));
 return {...batch,recipients:batch.recipients.map(r=>({...r,events:['delivered','bounced','complained','clicked','opened','delivery_delayed','failed'].filter(e=>flags.has(r.providerId+':'+e))}))};
}
