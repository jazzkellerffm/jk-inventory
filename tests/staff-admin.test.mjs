import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, verifyPin } from '../lib/staff/admin/pin.ts';
import { summarizeTickets, summarizeSumUp } from '../lib/staff/admin/finance.ts';

const valuation = { drinkCents:1500, bottles:{}, clubPerGuest:{} };
function order(overrides = {}) {
  return { id:'or_test', status:'completed', total:9700, currency:{code:'EUR',base_multiplier:100},
    line_items:[{type:'ticket',description:'Premium - 2 Guests · incl. 2 Drinks',quantity:1,value:9400,booking_fee:300,total:9700,
      event_summary:{event_id:'ev_test',name:'Concert',start_date:'2026-12-05T21:30:00+01:00'}}],
    transactions:[{type:'payment',amount:9700,currency:'EUR',pending:false,created_at:'2026-11-20T20:00:00Z',payment_method:'STRIPE'}], ...overrides };
}
test('PIN hashes are salted, require six digits and reject malformed input',()=>{
  const a=hashPin('123456'),b=hashPin('123456');
  assert.notEqual(a,b);assert.ok(verifyPin('123456',a));assert.equal(verifyPin('123455',a),false);
  for(const value of ['1234','1234567',null,{},'１２３４５６'])assert.equal(verifyPin(value,a),false);
  assert.equal(verifyPin('123456','not-a-hash'),false);
});
test('November cash and December event revenue are distinct, drinks are not added twice',()=>{
  const o=order();const nov=summarizeTickets([o],'2026-11',valuation),dec=summarizeTickets([o],'2026-12',valuation);
  assert.equal(nov.netPayments,9700);assert.equal(nov.nights.length,0);assert.equal(dec.netPayments,0);
  assert.equal(dec.nights[0].ticketCents,9400);assert.equal(dec.nights[0].includedCents,3000);
  assert.equal(dec.nights[0].admissionCents,6400);assert.equal(dec.nights[0].feeCents,300);
  assert.equal(dec.nights[0].upgradeCents,null);
});
test('unit value and fee multiply by quantity once; duplicate orders do not multiply totals',()=>{
  const o=order();o.line_items[0].quantity=2;o.line_items[0].total=19400;o.total=19400;o.transactions[0].amount=19400;
  const s=summarizeTickets([o,o],'2026-12',valuation);
  assert.equal(s.nights[0].ticketCents,18800);assert.equal(s.nights[0].guests,4);assert.equal(s.nights[0].includedCents,6000);
});
test('refund is attributed to its own payment month; event allocation is withheld',()=>{
  const o=order();o.transactions.push({...o.transactions[0],type:'refund',amount:-2000,created_at:'2026-12-06T12:00:00Z'});
  assert.equal(summarizeTickets([o],'2026-11',valuation).netPayments,9700);
  const dec=summarizeTickets([o],'2026-12',valuation);
  assert.equal(dec.netPayments,-2000);assert.ok(dec.nights[0].uncertain);assert.equal(dec.eventIssues,1);
});
test('missing bottle values never become zero; configured VIP valuation isolates upgrade',()=>{
  const o=order();o.line_items[0].description='VIP Table - World Star VIP · 2 Guests · Moët & Chandon';
  const unknown=summarizeTickets([o],'2026-12',valuation).nights[0];assert.equal(unknown.includedCents,null);
  const known=summarizeTickets([o],'2026-12',{...valuation,bottles:{'Flasche Moët':4000},clubPerGuest:{ev_test:2100}}).nights[0];
  assert.equal(known.includedCents,4000);assert.equal(known.admissionCents,5400);assert.equal(known.upgradeCents,1200);
});
test('unreconciled totals, offline payments and pending funds are not reliable event revenue',()=>{
  for(const change of [o=>o.total++,o=>o.transactions[0].payment_method='OFFLINE',o=>o.transactions[0].pending=true]){
    const o=order();change(o);assert.ok(summarizeTickets([o],'2026-12',valuation).nights[0].uncertain);
  }
});
test('calendar month uses Berlin midnight, service night stays with previous evening',()=>{
  const row={transaction_id:'a',type:'PAYMENT',status:'SUCCESSFUL',timestamp:'2026-11-30T23:30:00Z',amount:10,currency:'EUR'};
  const nov=summarizeSumUp([row,row],'2026-11'),dec=summarizeSumUp([row],'2026-12');
  assert.equal(nov.netPayments,0);assert.equal(nov.nights['2026-11-30'],1000);assert.equal(dec.netPayments,1000);
});
test('SumUp refunds are deducted once; uncertain service allocation stays null',()=>{
  const rows=[{id:'a',type:'PAYMENT',status:'REFUNDED',timestamp:'2026-11-19T20:00:00Z',amount:50,currency:'EUR',refunded_amount:10},
    {id:'b',type:'REFUND',status:'SUCCESSFUL',timestamp:'2026-11-20T20:00:00Z',amount:-10,currency:'EUR'}];
  const s=summarizeSumUp(rows,'2026-11');assert.equal(s.payments-s.refunds,4000);assert.equal(s.netPayments,null);assert.equal(s.nights['2026-11-19'],null);
  assert.throws(()=>summarizeSumUp([{...rows[0],currency:'USD'}],'2026-11'));
});
test('mixed-event order assigns each line only to its event month',()=>{
  const o=order();o.line_items.push({...o.line_items[0],event_summary:{event_id:'ev_nov',name:'November',start_date:'2026-11-20T21:00:00+01:00'}});
  o.total=19400;o.transactions[0].amount=19400;
  const s=summarizeTickets([o],'2026-11',valuation);assert.equal(s.netPayments,19400);assert.equal(s.nights.length,1);assert.equal(s.nights[0].ticketCents,9400);
});
test('signed Ticket Tailor v2 refunds reduce cash once and only in their refund month',()=>{
  const o=order();
  o.transactions.push({...o.transactions[0],type:'refund',amount:-1700});
  const s=summarizeTickets([o,o],'2026-11',valuation);
  assert.equal(s.payments,9700);assert.equal(s.refunds,1700);assert.equal(s.netPayments,8000);assert.equal(s.paymentIssues,0);
  o.transactions[1].amount=1700;
  assert.equal(summarizeTickets([o],'2026-11',valuation).netPayments,null);
  assert.equal(summarizeTickets([o],'2026-10',valuation).netPayments,0);
});
function sumupRefund() {
  const payment={id:'parent',type:'PAYMENT',status:'SUCCESSFUL',timestamp:'2026-10-31T22:30:00Z',amount:50,currency:'EUR',refunded_amount:10};
  const refund={...payment,type:'REFUND',status:'REFUNDED',timestamp:'2026-11-01T12:00:00Z',amount:10,refunded_amount:0};
  const event={id:99,transaction_id:'parent',type:'REFUND',status:'REFUNDED',timestamp:refund.timestamp,amount:10};
  const detail={id:'parent',currency:'EUR',timestamp:payment.timestamp,amount:50,events:[event]};
  return {payment,refund,event,detail};
}
test('SumUp reconciles separate refund rows against events, across calendar months',()=>{
  const {payment,refund,detail}=sumupRefund();
  const oct=summarizeSumUp([payment],'2026-10',[detail]);
  assert.equal(oct.netPayments,5000);assert.equal(oct.nights['2026-10-31'],4000);
  const nov=summarizeSumUp([refund,refund],'2026-11',[detail]);
  assert.equal(nov.netPayments,-1000);assert.equal(nov.refunds,1000);assert.deepEqual(nov.nights,{});
});
test('SumUp refund events and history are never double counted, including partial refunds',()=>{
  const {payment,refund,detail,event}=sumupRefund();
  payment.timestamp='2026-11-01T00:30:00Z';detail.timestamp=payment.timestamp;
  detail.events=[event,event];
  const result=summarizeSumUp([payment,payment,refund,refund],'2026-11',[detail]);
  assert.equal(result.payments,5000);assert.equal(result.refunds,1000);assert.equal(result.netPayments,4000);
  assert.equal(result.paymentIssues,0);assert.deepEqual(result.nights,{});
});
test('SumUp missing, mismatched or incomplete refund details do not produce trusted totals',()=>{
  const {payment,refund,detail}=sumupRefund();
  payment.timestamp='2026-11-01T20:00:00Z';detail.timestamp=payment.timestamp;
  for (const details of [[],[{...detail,id:'wrong'}],[{...detail,events:[]}],[{...detail,events:[{...detail.events[0],amount:9}]}]]) {
    const result=summarizeSumUp([payment,refund],'2026-11',details);
    assert.equal(result.netPayments,null);assert.ok(result.paymentIssues>0);
  }
});
test('two refunds on one payment keep their own dates and unique event IDs',()=>{
  const {payment,refund,detail,event}=sumupRefund();
  payment.refunded_amount=20;
  detail.events=[event,{...event,id:100,timestamp:'2026-12-01T12:00:00Z'}];
  assert.equal(summarizeSumUp([payment],'2026-10',[detail]).nights['2026-10-31'],3000);
  assert.equal(summarizeSumUp([refund],'2026-11',[detail]).netPayments,-1000);
  assert.equal(summarizeSumUp([{...refund,timestamp:'2026-12-01T12:00:00Z'}],'2026-12',[detail]).netPayments,-1000);
});
test('unvalued VIP bottles preserve the known drink portion and explicit missing quantities',()=>{
  const premium=order();
  const vip=order({id:'or_vip'});vip.line_items[0].description='VIP Table - 2 Guests · incl. 1 Bottle Crémant';
  vip.line_items[0].quantity=2;vip.line_items[0].total=19400;vip.total=19400;vip.transactions[0].amount=19400;
  const night=summarizeTickets([premium,vip],'2026-12',valuation).nights[0];
  assert.equal(night.includedDrinkCount,2);assert.equal(night.knownIncludedCents,3000);
  assert.deepEqual(night.includedItems,[{label:'Drink',quantity:2,unitCents:1500}]);
  assert.equal(night.includedCents,null);assert.equal(night.admissionCents,null);assert.equal(night.upgradeCents,null);
  assert.deepEqual(night.unvaluedSupplies,[{label:'Flasche Crémant',quantity:2}]);
  assert.equal(night.ticketCents,28200);
});
test('valued bottles complete the included total without duplicating drink values',()=>{
  const premium=order(),vip=order({id:'or_vip'});vip.line_items[0].description='VIP Table - 2 Guests · incl. 1 Bottle Crémant';
  const night=summarizeTickets([premium,vip],'2026-12',{...valuation,bottles:{'Flasche Crémant':3000}}).nights[0];
  assert.equal(night.knownIncludedCents,6000);assert.equal(night.includedCents,6000);
  assert.deepEqual(night.includedItems,[{label:'Drink',quantity:2,unitCents:1500},{label:'Flasche Crémant',quantity:1,unitCents:3000}]);
  assert.equal(night.admissionCents,12800);assert.deepEqual(night.unvaluedSupplies,[]);
});
test('cancelled bookings are excluded from valid event packages but cash and refunds remain',()=>{
  const valid=order(),cancelled=order({id:'or_cancelled',status:'cancelled'});
  cancelled.line_items[0].type='void';
  cancelled.transactions.push({...cancelled.transactions[0],type:'refund',amount:-9400});
  const cash=summarizeTickets([valid,cancelled],'2026-11',valuation);
  assert.equal(cash.netPayments,10000);assert.equal(cash.refunds,9400);
  const events=summarizeTickets([valid,cancelled],'2026-12',valuation);
  assert.equal(events.excludedEventOrders,1);assert.equal(events.eventIssues,0);
  assert.equal(events.nights[0].ticketCents,9400);assert.equal(events.nights[0].addonCents,0);
});
test('cancelled credit bookings do not block unrelated valid event totals',()=>{
  const cancelled=order({status:'cancelled'});cancelled.line_items[0].type='void';
  const cash=summarizeTickets([cancelled],'2026-11',valuation);
  const events=summarizeTickets([cancelled],'2026-12',valuation);
  assert.equal(cash.netPayments,9700);assert.equal(events.excludedEventOrders,1);
  assert.equal(events.eventIssues,0);assert.deepEqual(events.nights,[]);
});
test('void lines in a completed order cannot become add-on revenue or included entitlements',()=>{
  const o=order();o.line_items.push({...o.line_items[0],type:'void'});o.total=19400;o.transactions[0].amount=19400;
  const night=summarizeTickets([o],'2026-12',valuation).nights[0];
  assert.equal(night.ticketCents,9400);assert.equal(night.addonCents,0);assert.equal(night.includedDrinkCount,2);
});
test('included breakdown reconciles mixed package quantities, bottles and configured prices',()=>{
  const premium=order(),vip=order({id:'or_vip'}),worldstar=order({id:'or_worldstar'});
  vip.line_items[0].description='VIP Table - 2 Guests · incl. 1 Bottle Crémant';
  worldstar.line_items[0].description='VIP Table - World Star VIP · 2 Guests · Moët & Chandon';
  worldstar.line_items[0].value=20000;
  for(const o of [premium,vip,worldstar]) {
    o.line_items[0].quantity=2;o.line_items[0].total=(o.line_items[0].value+300)*2;
    o.total=o.line_items[0].total;o.transactions[0].amount=o.total;
  }
  const night=summarizeTickets([premium,vip,worldstar,order({id:'or_more'}),vip],'2026-12',{
    ...valuation,drinkCents:1400,bottles:{'Flasche Crémant':5000,'Flasche Moët':12900},
  }).nights[0];
  assert.deepEqual(night.includedItems,[{label:'Drink',quantity:6,unitCents:1400},{label:'Flasche Crémant',quantity:2,unitCents:5000},{label:'Flasche Moët',quantity:2,unitCents:12900}]);
  assert.equal(night.includedItems.reduce((sum,item)=>sum+item.quantity*item.unitCents,0),night.knownIncludedCents);
  assert.equal(night.knownIncludedCents,44200);
  assert.equal(night.admissionCents+night.includedCents,night.ticketCents);
});
test('invalid valuation cannot appear as a priced line in the included breakdown',()=>{
  const o=order();o.line_items[0].description='VIP Table - World Star VIP · 2 Guests · Moët & Chandon';
  const night=summarizeTickets([o],'2026-12',{...valuation,bottles:{'Flasche Moët':12900}}).nights[0];
  assert.deepEqual(night.includedItems,[]);assert.equal(night.knownIncludedCents,0);
  assert.equal(night.includedCents,null);assert.equal(night.admissionCents,null);
  assert.ok(night.unvaluedSupplies.some(item=>item.label==='Ticketbewertung zu prüfen'));
});

test('full event amount includes actual variable booking fees and add-ons once',async()=>{
  const {ticketTotal}=await import('../lib/staff/admin/finance.ts');
  const o=order();
  o.line_items.push({...o.line_items[0],quantity:2,value:1500,booking_fee:500,total:4000,type:'product',description:'Bottle'});
  o.total=13700;o.transactions[0].amount=13700;
  const night=summarizeTickets([o,o],'2026-12',valuation).nights[0];
  assert.equal(night.ticketCents,9400);assert.equal(night.addonCents,3000);assert.equal(night.feeCents,1300);
  assert.equal(ticketTotal(night),13700);
  assert.equal(night.admissionCents+night.includedCents+night.addonCents+night.feeCents,13700);
  assert.equal(ticketTotal({...night,uncertain:true}),null);
});

test('daily overview combines providers once and keeps drinks in the ticket value',async()=>{
  const {eveningDashboard}=await import('../lib/staff/admin/dashboard.ts');
  const o=order(), now=Date.parse('2026-12-06T00:29:00+01:00');
  const ticket=summarizeTickets([o],'2026-12',valuation);
  const events=[{id:'ev_test',name:'Concert',date:'2026-12-05',start:Date.parse(o.line_items[0].event_summary.start_date)/1000}];
  const bar={payments:5000,refunds:0,netPayments:5000,paymentIssues:0,nights:{'2026-12-05':5000}};
  const result=eveningDashboard(events,ticket,bar,now);
  assert.equal(result.date,'2026-12-05');assert.equal(result.phase,'ended');
  assert.equal(result.ticketTotal,9700);assert.equal(result.combinedCents,14700);
  assert.equal(result.includedCents,3000);assert.equal(result.barWithIncludedCents,8000);
  assert.equal(eveningDashboard(events,ticket,bar,Date.parse('2026-12-06T02:59:59+01:00')).date,'2026-12-05');
  const reset=eveningDashboard(events,ticket,bar,Date.parse('2026-12-06T03:00:00+01:00'));
  assert.equal(reset.date,'2026-12-06');assert.equal(reset.ticketTotal,0);assert.equal(reset.sumupCents,0);assert.equal(reset.events.length,0);
  const prior=eveningDashboard(events,ticket,bar,Date.parse('2026-12-05T23:59:59+01:00'));
  assert.equal(prior.phase,'started');
});

test('daily service date uses Berlin through month-end and both clock changes',async()=>{
  const {eveningDashboard}=await import('../lib/staff/admin/dashboard.ts');
  for(const [timestamp,date] of [
    ['2026-12-01T01:00:00+01:00','2026-11-30'],
    ['2026-07-01T02:59:59+02:00','2026-06-30'],['2026-07-01T03:00:00+02:00','2026-07-01'],
    ['2026-10-25T02:30:00+02:00','2026-10-24'],['2026-10-25T02:30:00+01:00','2026-10-24'],
    ['2026-10-25T03:00:00+01:00','2026-10-25'],['2026-03-29T03:00:00+02:00','2026-03-29']]) {
    assert.equal(eveningDashboard([],null,null,Date.parse(timestamp)).date,date);
  }
});

test('daily failures and incomplete valuation are not presented as zero or a total',async()=>{
  const {eveningDashboard}=await import('../lib/staff/admin/dashboard.ts');
  const o=order(),ticket=summarizeTickets([o],'2026-12',valuation);
  const now=Date.parse('2026-12-05T23:00:00+01:00'),events=[{id:'ev_test',name:'Concert',date:'2026-12-05',start:1}];
  const bar={payments:5000,refunds:0,netPayments:5000,paymentIssues:0,nights:{'2026-12-05':5000}};
  for(const [ev,tt,su] of [[null,ticket,bar],[events,null,bar],[events,ticket,null],[events,ticket,{...bar,paymentIssues:1}]]) {
    assert.equal(eveningDashboard(ev,tt,su,now).combinedCents,null);
  }
  ticket.nights[0].includedCents=null;ticket.nights[0].unvaluedSupplies=[{label:'Glas Crémant',quantity:2}];
  const partial=eveningDashboard(events,ticket,bar,now);
  assert.equal(partial.ticketTotal,9700);assert.equal(partial.combinedCents,14700);
  assert.equal(partial.knownIncludedCents,3000);assert.equal(partial.barWithIncludedCents,null);
  // An unknown event must not disappear from the evening total.
  assert.equal(eveningDashboard([],ticket,bar,now).ticketTotal,null);
});

test('multiple events share one service evening without duplicating SumUp',async()=>{
  const {eveningDashboard}=await import('../lib/staff/admin/dashboard.ts');
  const o=order(),ticket=summarizeTickets([o],'2026-12',valuation);
  ticket.nights.push({...ticket.nights[0],id:'ev_second'});
  const events=ticket.nights.map(n=>({id:n.id,name:n.name,date:n.date,start:1}));
  const bar={payments:5000,refunds:0,netPayments:5000,paymentIssues:0,nights:{'2026-12-05':5000}};
  const result=eveningDashboard(events,ticket,bar,Date.parse('2026-12-05T23:00:00+01:00'));
  assert.equal(result.ticketTotal,19400);assert.equal(result.combinedCents,24400);assert.equal(result.barWithIncludedCents,11000);
});

import { buildHall, rank, series } from '../lib/staff/admin/hall.ts';
import { measureSale } from '../lib/staff/admin/hall-sales.ts';

function exampleHall() {
  const ticket = summarizeTickets([order()],'2026-12',valuation);
  const event = {...ticket.nights[0],ticketCents:9000,feeCents:200,addonCents:1500};
  ticket.nights = [event,{...event,id:'second',ticketCents:10700,feeCents:0,addonCents:0}];
  const payment = {id:'p',type:'PAYMENT',status:'SUCCESSFUL',currency:'EUR',amount:119,timestamp:'2026-12-06T01:55:00Z'};
  const bar = summarizeSumUp([payment,payment],'2026-12');
  return {month:'2026-12',asOf:Date.parse('2026-12-06T02:00:00Z'),ticket,bar};
}
test('Hall groups same-night events once, includes fees and extras and splits VAT by source',()=>{
  const data=exampleHall();
  assert.equal(buildHall({...data,asOf:data.asOf-1}).nights.length,0);
  const {nights}=buildHall(data);
  assert.equal(nights.length,1);
  const n=nights[0];
  assert.equal(n.gross,33300);assert.equal(n.netTickets,20000);assert.equal(n.netBar,10000);
  assert.equal(n.net,30000);assert.equal(n.margin,null);assert.equal(n.guests,4);
  assert.equal(n.hours['02'],11900);assert.equal(n.spend,2975);
  assert.deepEqual(series(nights,data.month,data.asOf),[0,0,0,0,33300]);
  assert.equal(buildHall(data,{[n.date]:{band:'10',team:'5,50',other:'0'}}).nights[0].margin,28450);
  assert.equal(buildHall(data,{[n.date]:{band:'10',team:'5,50'}}).nights[0].margin,null);
});
test('Hall omits uncertain nights and running nights, missing sources and unknown guest averages',()=>{
  const data=exampleHall();
  assert.equal(buildHall({...data,bar:null}).nights.length,0);
  data.ticket.nights[0].unknownGuests=true;
  assert.equal(buildHall(data).nights[0].spend,null);
  data.ticket.nights[0].uncertain=true;
  data.bar.nights['2026-12-04']=5000;
  data.bar.nights['2026-12-06']=99900;
  assert.deepEqual(buildHall(data).missing,['2026-12-04','2026-12-05']);
  assert.equal(buildHall(data).nights.length,0);
});
test('Hall ranks independently by net, gross and contribution with deterministic ties',()=>{
  const rows=[{date:'02',gross:10700,net:10000,margin:null},{date:'01',gross:11000,net:9244,margin:-10},{date:'03',gross:11000,net:9244,margin:0}];
  assert.deepEqual(rank(rows,'gross').map(n=>n.date),['01','03','02']);
  assert.equal(rank(rows,'net')[0].date,'02');
  assert.deepEqual(rank(rows,'margin').map(n=>n.date),['03','01']);
});
test('Hall product awards count each line once and do not treat custom amounts as cocktails',()=>{
  const item=(name,quantity,value)=>({name:name==='Cocktails'?'Espresso Martini':name==='Mocktails'?'Purple No Rain':'Hummus',quantity,categories:[{name}],price:{total_gross_amount_final:value}});
  const receipt={currency:{code:'EUR',scale:2},items:[item('Bar Snacks',2,3000),item('Cocktails',2,2400),
    item('Mocktails',1,900),{...item('Cocktails',1,400),type:'CUSTOM'}]};
  assert.deepEqual(measureSale(receipt),{snacks:3000,portions:2,drinks:3300,cocktails:3,other:400,cocktailsComplete:true});
  assert.throws(()=>measureSale({...receipt,items:[{quantity:1}]}));
  const unnamed=measureSale({...receipt,items:[{...item('Cocktails',2,2400),name:undefined}]});
  assert.equal(unnamed.cocktailsComplete,false);assert.equal(unnamed.cocktails,0);assert.equal(unnamed.drinks,2400);
});

test('Hall refund is attributed to the payment hour and displayed once even after month end',()=>{
  const {payment,refund,detail}=sumupRefund();
  const result=summarizeSumUp([payment,refund,refund],'2026-10',[detail]);
  assert.deepEqual(Object.values(result.hours['2026-10-31']),[4000]);
});

import { crewCard } from '../lib/staff/admin/crew-card.ts';
test('Crew PNG awards use quantities and allow only non-financial team fields',()=>{
  const nights=[
    {date:'2026-12-01',name:'Jam Session',guests:34,net:250001,gross:290003,margin:145456},
    {date:'2026-12-04',name:'Club Night 35 €',guests:59,band:'secret'},
  ];
  const sales={'2026-12-01':{portions:7,snacks:4000,cocktails:40,includedCocktails:0,cocktailsComplete:true},'2026-12-04':{portions:10,snacks:3500,cocktails:12,includedCocktails:0,cocktailsComplete:true}};
  const card=crewCard(nights,sales);
  assert.deepEqual(card.awards.map(n=>[n.kind,n.count,n.date]),[['cocktails',40,'2026-12-01'],['portions',10,'2026-12-04'],['guests',59,'2026-12-04']]);
  assert.doesNotMatch(JSON.stringify(card),/€|secret|145456|250001|290003|4000|3500/);
  assert.deepEqual(crewCard(nights,undefined,true).awards.map(n=>n.count),[59,34]);
  assert.equal(crewCard(nights,{}).mode,'guests');
  assert.equal(crewCard([],undefined),null);
});
