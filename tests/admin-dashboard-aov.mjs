import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const selected='2027-01-01', yesterday='2026-12-31', empty='2026-12-30';
const store = {
  [selected]: [
    { amount: 28.00, status: 'paid', paymentMethod: 'Stripe' },
    { amount: '35.01', status: 'paid', archived: true, paymentMethod: 'Stripe' },
    { amount: 0, status: 'paid', paymentMethod: 'Square' },
    { amount: 50, status: 'cancelled' },
    { amount: 40, status: 'refunded' },
    // Older ledger records sometimes have no status, and existing revenue
    // counts them; do not invent a separate AOV-only filter.
    { amount: 8.99 },
  ],
  [yesterday]: [{ amount: '1.00', status: 'paid' }, { amount: '1.01', status: 'paid' }],
  [empty]: [{ amount: 20, status: 'refunded' }, { amount: 9, status: 'cancelled' }],
};
const calls=[];
const context=vm.createContext({console});
const analytics=new vm.SyntheticModule(['getOrders','getEventCounts','dateKeysForRange','todayKey'],function(){
  this.setExport('getOrders',async date=>{calls.push(['revenueDate',date]);return store[date]||[];});
  this.setExport('getEventCounts',async dates=>{calls.push(['funnelRange',dates[0]]);return {pageview:10,addtocart:5,checkout_start:3,checkout_payment:2,checkout_review:2,purchase:2};});
  this.setExport('dateKeysForRange',range=>[range]);
  this.setExport('todayKey',()=>selected);
},{context});
const route=new vm.SourceTextModule(await fs.readFile('pages/api/admin/dashboard.js','utf8'),{context});
await route.link(spec=>{assert.equal(spec,'../../../lib/analyticsStore');return analytics;});await route.evaluate();
async function call(query,method='GET'){
  const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await route.namespace.default({method,query},res);return res;
}
let r=await call({date:selected,range:'7d'});
assert.equal(r.code,200);assert.equal(r.body.revenue,72);assert.equal(r.body.orderCount,4);assert.equal(r.body.averageOrderValue,18);
assert.equal(r.body.paymentMethods.reduce((n,m)=>n+m.count,0),r.body.orderCount);
assert.deepEqual(calls.splice(0),[['revenueDate',selected],['funnelRange','7d']]);
r=await call({date:yesterday,range:'today'});
assert.equal(r.body.revenueDate,yesterday);assert.equal(r.body.orderCount,2);assert.equal(r.body.averageOrderValue,1.01,'half-cent round to nearest cent');
r=await call({date:empty,range:'30d'});
assert.equal(r.body.orderCount,0);assert.equal(r.body.revenue,0);assert.equal(r.body.averageOrderValue,0);
r=await call({date:'invalid',range:'invalid'});
assert.equal(r.body.revenueDate,selected);assert.equal(r.body.funnelRange,'today');assert.equal(r.body.averageOrderValue,18);
assert.equal((await call({},'POST')).code,405);
const ui=await fs.readFile('pages/admin/index.jsx','utf8');
assert.ok(ui.includes('Average order value (AOV)'));
assert.ok(ui.includes('revenueStats.averageOrderValue.toFixed(2)'));
assert.ok(ui.includes('dashboard?.revenueDate === revenueDate'));
console.log('PASS selected revenue date independent of funnel range; cancelled/refunded excluded, archived/legacy counted consistently, zero orders, USD cents including half-cent, and dashboard AOV card wiring. No live records.');
