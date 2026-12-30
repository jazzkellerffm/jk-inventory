import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ticketQuota } from '../lib/staff/ticket-quotas.ts';
import { quotaSegments } from '../lib/staff/quota-display.ts';
import { isEventSoldOut, publicAvailabilityRow } from '../lib/staff/public-availability.ts';
import { readTicketFeed, readPublicAvailability } from '../lib/staff/tickets.ts';

const now = Date.parse('2026-12-16T21:44:00Z') / 1000;
const type = (id, group_id, quantity_issued, quantity) => ({
  id, group_id, type:'GA', status:'on_sale', access_code:null, hide_until:null, hide_after:null,
  min_per_order:1, max_per_order:12, quantity_issued, quantity, quantity_total:quantity_issued+quantity,
  quantity_held:0, quantity_in_baskets:0,
});
// Actual December 26 stock pattern; package alternatives share a single group cap.
function event(extra={}) {
  const groups = [['club','Club',12,[[1,3],[8,4],[2,2],[1,2]]],
    ['premium','Premium',8,[[4,4],[0,3],[1,2]]],['vip','VIP Table',1,[[0,2],[0,2],[1,0]]],
    ['plus','Club PLUS',5,[[4,1],[1,4],[0,5]]]];
  return { id:'ev_9466563', name:'New York Jazz Bar LIVE Saturday Edition', status:'published',
    start:{date:'2026-12-26',unix:Date.parse('2026-12-26T20:30:00Z')/1000},
    hidden:'false', private:'false', unavailable:'false', tickets_available:'true', access_code:null,
    unavailable_status:null, available_status:null, tickets_available_at:null,tickets_unavailable_at:null,
    bundles:[],total_holds:0,total_issued_tickets:23,max_tickets_sold_per_occurrence:null,
    ticket_types:groups.flatMap(([id,, ,types])=>types.map(([used,free],i)=>type(id+i,id,used,free))),
    ticket_groups:groups.map(([id,name,max_quantity,types])=>({id,name,max_quantity,
      ticket_ids:types.map((_,i)=>id+i),bundle_ids:[],min_per_order:null,max_per_order:null})),...extra };
}
const quota = e=>ticketQuota(e,now);
function openGroups(...ids) {
  const e=event();
  for(const g of e.ticket_groups){
    const issued=e.ticket_types.filter(t=>t.group_id===g.id).reduce((sum,t)=>sum+t.quantity_issued,0);
    g.max_quantity=issued+(ids.includes(g.id)?3:0);
  }
  return e;
}

test('26 December: 54 guests, three shared premium packages, not nine alternatives',()=>{
  const e=event();
  const q=quota(e);
  assert.equal(q.label,'Nur Premium');
  assert.deepEqual(q.groups.map(g=>[g.label,g.booked,g.capacity,g.remaining]),[
    ['Club',12,12,0],['Premium',5,8,3],['VIP',1,1,0],['Club PLUS',5,5,0],
  ]);
  assert.equal(isEventSoldOut(e,now),false);
  assert.deepEqual(publicAvailabilityRow(e,e.start.date,54,now),{eventId:e.id,date:'2026-12-26',status:'nearly-sold-out',demandLevel:9,bookable:true});
});
test('all single groups, multiple available, all regularly available, and reopening',()=>{
  for(const [id,label] of [['club','Club'],['plus','Club PLUS'],['premium','Premium'],['vip','VIP']]) {
    assert.equal(quota(openGroups(id)).label,'Nur '+label);
  }
  assert.equal(quota(openGroups('club','plus')).label,'Limited');
  assert.equal(quota(openGroups('club','plus','premium','vip')).label,'Pakete');
  const unbounded=event();unbounded.ticket_groups[1].max_quantity=null;
  assert.equal(quota(unbounded).groups[1].remaining,9);
  const cap=event({max_tickets_sold_per_occurrence:24});
  assert.equal(quota(cap).groups[1].remaining,1);assert.equal(quota(cap).eventRemaining,1);
});
test('zero configured capacity can advise Kontingent voll without becoming Sold out; true Sold out retains precedence',()=>{
  const none=event({tickets_available:'false',total_issued_tickets:0,ticket_types:[type('t','g',0,1)],
    ticket_groups:[{id:'g',name:'Club',max_quantity:0,ticket_ids:['t'],bundle_ids:[],min_per_order:null,max_per_order:null}]});
  assert.equal(isEventSoldOut(none,now),false);assert.equal(quota(none).label,'Kontingent voll');
  const auto=openGroups();auto.tickets_available='false';
  assert.equal(isEventSoldOut(auto,now),true);assert.equal(quota(auto),null);
  assert.equal(quota(event({unavailable:true,unavailable_status:'Sold out',tickets_available:false})),null);
  const global=event({max_tickets_sold_per_occurrence:23,tickets_available:false});
  assert.equal(quota(global).label,'Kontingent voll');
});
test('known closures, past, holds, baskets, restricted or missing stock and contradictory flags suppress quota warnings',()=>{
  const cases=[e=>{e.hidden='true'},e=>{e.private='true'},e=>{e.status='sales_closed'},e=>{e.unavailable=true},
    e=>{e.start.unix=now-1},e=>{e.tickets_available_at=now+3600},e=>{e.tickets_unavailable_at=now-1},
    e=>{e.total_holds=1},e=>{e.ticket_types[0].quantity_held=1},e=>{e.ticket_types[0].quantity_in_baskets=1},
    e=>{e.ticket_types[0].access_code='secret'},e=>{e.ticket_types[0].status='off_sale'},
    e=>{e.ticket_types[0].hide_until=now+3600},e=>{e.ticket_types[0].type='reserved_seating'},e=>{e.ticket_types[0].min_per_order=2},
    e=>{e.ticket_types[0].quantity_total=999},e=>{e.ticket_groups[0].ticket_ids.pop()},e=>{e.ticket_groups[0].bundle_ids.push('b')},
    e=>{e.total_issued_tickets=24},e=>{delete e.max_tickets_sold_per_occurrence},e=>{delete e.ticket_groups[1].max_quantity},
    e=>{e.tickets_available='false'},e=>{e.available_status='Coming soon'}];
  for(const [i,change] of cases.entries()){const e=event();change(e);assert.equal(quota(e),null,'case '+i);}
});
test('Staff feed includes group advisory from existing snapshot, refreshes after reopening; Public projection does not disclose quotas',async t=>{
  let current=event(),clock=now*1000,eventReads=0;
  t.mock.method(Date,'now',()=>clock);
  // 23 paid packages, 54 actual booked guests, independently of remaining stock.
  const sizes={club:[1,2,3,4],premium:[2,3,4],vip:[2,3,4],plus:[2,3,4]};
  const names={club:'Club',premium:'Premium',vip:'VIP',plus:'Club PLUS'};
  const issued=current.ticket_types.flatMap(t=>Array.from({length:t.quantity_issued},(_,j)=>({
    id:t.id+'-'+j,event_id:current.id,ticket_type_id:t.id,description:names[t.group_id]+' '+sizes[t.group_id][Number(t.id.slice(-1))]+' Guests',status:'valid',created_at:now-86401,
  })));
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input);
    if(u.pathname==='/v1/events'){eventReads++;return Response.json({data:[current],links:{next:null}});}
    if(u.pathname==='/v1/issued_tickets')return Response.json({data:issued,links:{next:null}});
    if(u.pathname==='/v2/orders')return Response.json({data:[],links:{next:null}});
    throw new Error('Unexpected request');
  });
  let feed=await readTicketFeed('quota-test');
  assert.equal(feed.nights[0].guests,54);assert.equal(feed.nights[0].quota.label,'Nur Premium');assert.equal(eventReads,1);
  assert.deepEqual(feed.nights[0].quota.groups[0].mix.packages,[{size:1,count:1},{size:2,count:8},{size:3,count:2},{size:4,count:1}]);
  assert.equal(feed.nights[0].packageMix.reduce((sum,c)=>sum+c.guests,0),54);
  assert.equal(feed.nights[0].packageMix.reduce((sum,c)=>sum+c.tickets,0),23);
  const publicFeed=await readPublicAvailability('quota-test',clock);
  assert.equal(publicFeed.events[0].status,'nearly-sold-out');assert.deepEqual(Object.keys(publicFeed.events[0]).sort(),['bookable','date','demandLevel','eventId','status']);
  current=openGroups('club','plus','premium','vip');clock+=61_000;
  feed=await readTicketFeed('quota-test');assert.equal(feed.nights[0].quota.label,'Pakete');assert.equal(feed.nights[0].packageMix.length,4);assert.equal(eventReads,3);
});
test('public VIP count follows shared pools, World Star and event caps without extra reads', async t => {
  const e = event();
  const vip = e.ticket_groups.find(g => g.id === 'vip');
  const world = { ...type('world','vip',0,1), name:'World Star VIP · 2 Guests' };
  vip.ticket_ids.push(world.id);
  e.ticket_types.push(world);
  let eventReads = 0, ticketReads = 0, reads = 0;
  t.mock.method(globalThis, 'fetch', async input => {
    const path = new URL(input).pathname;
    if (path === '/v1/events') {
      eventReads++;
      return Response.json({data:[e],links:{next:null}});
    }
    if (path !== '/v1/issued_tickets') throw new Error('Unexpected request');
    ticketReads++;
    const data = e.ticket_types.flatMap(t => Array.from({length:t.quantity_issued}, (_,i) =>
      ({id:t.id+'-'+i, event_id:e.id, status:'valid', description:'2 Guests'})));
    return Response.json({data,links:{next:null}});
  });
  async function check(tables) {
    const {events:[row]} = await readPublicAvailability('vip-test',now*1000);
    reads++;
    assert.deepEqual(row, {eventId:e.id, date:e.start.date, status:'high-demand', demandLevel:8,
      bookable:true, ...(tables ? {vipTableAvailable:true, vipTablesLeft:tables} : {})});
  }
  await check(0); // One table already sold, individual alternatives still have stock.
  vip.max_quantity = 2;
  await check(1);
  vip.max_quantity = 3;
  await check(2);
  for (const ticket of e.ticket_types.filter(t => t.group_id === 'vip' && t !== world)) ticket.status = 'sold_out';
  await check(1); // Only World Star remains.
  world.quantity = 0;
  world.quantity_in_baskets = 1;
  await check(0);
  world.quantity_in_baskets = 0;
  world.quantity_held = e.total_holds = 1;
  await check(0);
  world.quantity_held = e.total_holds = 0;
  world.quantity = 1;
  world.status = 'hidden';
  await check(0);
  world.status = 'on_sale';
  await check(1);
  // A separate pool may add a table, but it does not raise an occurrence cap.
  vip.ticket_ids.pop();
  world.group_id = 'worldstar';
  e.ticket_groups.push({...vip, id:'worldstar', name:'Worldstars VIP', max_quantity:1, ticket_ids:[world.id]});
  e.ticket_types.find(t => t.id === 'vip0').status = 'on_sale';
  await check(3);
  e.max_tickets_sold_per_occurrence = e.total_issued_tickets + 1;
  await check(1);
  e.max_tickets_sold_per_occurrence = e.total_issued_tickets;
  await check(0);
  assert.equal(eventReads,reads);
  assert.equal(ticketReads,reads);
});

test('existing champagne Sold out pill takes precedence; quota disclosure has keyboard-native button and event-specific Service & Door navigation',()=>{
  const ui=readFileSync(new URL('../components/staff/ticket-sales.tsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../app/staff/staff.css',import.meta.url),'utf8');
  assert.match(ui,/n\.soldOut && \(n\.packageMix && state !== "unavailable"\s*\? <button type="button" className="quota-pill sold-out-pill" aria-expanded=[\s\S]*?>Sold out<ChevronDown size=\{12\}/);
  assert.match(ui,/<small className="quota-pill sold-out-pill sold-out-static">Sold out<\/small>/);
  assert.match(ui,/!n\.soldOut && !n\.quota && n\.packageMix && state !== "unavailable" && <button type="button" className="quota-pill package-mix-toggle"/);
  assert.doesNotMatch(ui,/\(n\.soldOut \|\| !n\.quota\) && n\.packageMix && state !== "unavailable" && <button/);
  assert.match(ui,/\(n\.soldOut \|\| !n\.quota\) && n\.packageMix && state !== "unavailable" && openQuota===n\.id && <div className="quota-details"/);
  assert.match(ui,/!n\.soldOut && n\.quota && state !== "unavailable" && <button type="button" className=\{`quota-pill.*?`\} aria-expanded=/);
  assert.match(css,/\.sold-out-pill\s*\{[^}]*background:#f2e8ce;/);
  assert.match(ui,/Pakete, keine Sitzplätze/);
  assert.doesNotMatch(ui,/app\.tickettailor\.com|Ticket Tailor öffnen/);
  assert.match(ui,/onOpenService=\{\(\)=>servicePlan\.current\?\.openEvent\(n\.id\)\}/);
  assert.match(ui,/aria-controls="service-door" onClick=\{onOpenService\}/);
  const service=readFileSync(new URL('../components/staff/service-plan.tsx',import.meta.url),'utf8');
  assert.match(service,/openEvent\(eventId\)\{[\s\S]*?setSelected\(eventId\);\s*setView\("Vorbestellungen"\);\s*setOpen\(true\);/);
  assert.match(service,/scrollIntoView\(\{block:"start"/);
  assert.match(service,/Gebuchte Included Drinks/);
  assert.match(service,/<List key=\{id\} night=\{night\}/);
});


test('visual package segments distinguish booked, free and non-bookable capacity without fabricating a limit',()=>{
  const kinds=(capacity,booked,remaining)=>quotaSegments({capacity,booked,remaining}).map(s=>s.kind);
  assert.deepEqual(kinds(8,3,5),[...Array(3).fill('booked'),...Array(5).fill('free')]);
  assert.deepEqual(kinds(8,3,2),['booked','booked','booked','free','free','unavailable','unavailable','unavailable']);
  assert.deepEqual(kinds(2,2,0),['booked','booked']);
  assert.deepEqual(kinds(2,4,0),['booked','booked']);
  assert.deepEqual(kinds(null,2,4),[]);
  assert.deepEqual(kinds(0,0,0),[]);
  assert.deepEqual(quotaSegments({capacity:1000,booked:700,remaining:100}),[
    {kind:'booked',count:700},{kind:'free',count:100},{kind:'unavailable',count:200}]);
});

test('quota package mix uses valid admissions, exact ticket type ids and reconciles each shared group',()=>{
 const e=event();
 const admissions=e.ticket_types.flatMap((t,i)=>Array.from({length:t.quantity_issued},(_,j)=>({
  id:t.id+'-'+j,event_id:e.id,status:'valid',ticket_type_id:t.id,
  description:(t.group_id==='plus'?'Club PLUS':'Club')+' '+(i%4+1)+' Guests',
 })));
 const q=ticketQuota(e,now,[...admissions,admissions[0],
  {...admissions[0],id:'void',status:'voided'},
  {...admissions[0],id:'addon',add_on_id:'ao_1'},
  {...admissions[0],id:'other',event_id:'ev_other'}]);
 assert.deepEqual(q.groups[0].mix.packages,[{size:1,count:1},{size:2,count:8},{size:3,count:2},{size:4,count:1}]);
 assert.equal(q.groups[3].mix.tickets,5);
 assert.equal(q.groups[1].mix.tickets,5); // Group by exact TT type, even if descriptions have a different category.
 const missing=ticketQuota(e,now,admissions.slice(1));
 assert.equal(missing.groups[0].mix,undefined);
 assert.equal(missing.groups[3].mix.tickets,5);
 const unknown=ticketQuota(e,now,admissions.map((a,i)=>i===0?{...a,description:'unknown'}:a));
 assert.equal(unknown.groups[0].mix.unknown,1);
});


// Reproduce the actual shared-pool configurations observed 17 December.
function configuredEvent(date,groups,extra={}) {
 const e=event({start:{date,unix:Date.parse(date+'T20:30:00Z')/1000},...extra});
 e.ticket_types=groups.flatMap(([id,label,cap,rows])=>rows.map(([booked,stock,basket=0,status='on_sale',held=0],i)=>({
   ...type(id+i,id,booked,stock),status,quantity_in_baskets:basket,quantity_held:held,
   quantity_total:booked+stock+basket+held
 })));
 e.ticket_groups=groups.map(([id,name,max_quantity,rows])=>({id,name,max_quantity,ticket_ids:rows.map((_,i)=>id+i),bundle_ids:[],min_per_order:null,max_per_order:null}));
 e.total_issued_tickets=e.ticket_types.reduce((sum,t)=>sum+t.quantity_issued,0);
 return e;
}
const satGroups=[
 ['club','Club',10,[[8,0],[0,4],[2,0]]],
 ['plus','Club PLUS',8,[[1,1],[5,2,1],[0,4],[1,2]]],
 ['premium','Premium',8,[[2,6],[1,3],[0,2]]],
 ['vip','VIP Table',2,[[0,1],[0,2],[0,2],[0,2]]],
];
const januaryGroups=[
 ['club','Club',17,[[0,2],[8,4],[1,3],[1,2]]],
 ['plus','Club PLUS',3,[[0,3,0,'hidden'],[0,3,0,'hidden'],[0,3,0,'hidden']]],
 ['premium','Premium',8,[[1,7],[0,3],[0,3]]],
 ['vip','VIP Table',1,[[0,2],[0,2],[0,1]]],
];

test('19 December: a checkout basket consumes the last shared Club PLUS package without hiding the other quota groups',()=>{
 const e=configuredEvent('2026-12-19',satGroups);
 const q=quota(e);
 assert.equal(q.label,'Limited');
 assert.deepEqual(q.groups.map(g=>[g.label,g.booked,g.remaining,g.inBaskets,g.state]),[
  ['Club',10,0,0,'exhausted'],['Club PLUS',7,0,1,'reserved'],['Premium',3,5,0,'available'],['VIP',0,2,0,'available']
 ]);
 assert.deepEqual(quotaSegments(q.groups[1]).map(s=>s.kind),[...Array(7).fill('booked'),'reserved']);
 const t=e.ticket_types.find(t=>t.quantity_in_baskets===1);t.quantity_in_baskets--;t.quantity++;
 const reopened=quota(e);assert.equal(reopened.groups[1].remaining,1);assert.equal(reopened.groups[1].state,'available');
 assert.equal(isEventSoldOut(e,now),false);
});
test('7 January: hidden Club PLUS stock is grey and not counted as public bookability; reopening restores normal quotas',()=>{
 const e=configuredEvent('2027-01-07',januaryGroups);
 const q=quota(e);
 assert.equal(q.label,'Limited');
 assert.deepEqual(q.groups.map(g=>[g.label,g.booked,g.remaining,g.state]),[
  ['Club',10,7,'available'],['Club PLUS',0,0,'hidden'],['Premium',1,7,'available'],['VIP',0,1,'available']
 ]);
 assert.deepEqual(quotaSegments(q.groups[1]).map(s=>s.kind),['unavailable','unavailable','unavailable']);
 for(const t of e.ticket_types)t.status='on_sale';
 const reopened=quota(e);assert.equal(reopened.label,'Pakete');assert.equal(reopened.groups[1].remaining,3);
});
test('holds and baskets subtract once from each shared limit; never create a sold-out claim',()=>{
 const e=configuredEvent('2026-12-19',[
  ['a','Club',3,[[1,3,0,'on_sale',1]]],
  ['b','Premium',3,[[1,2,1]]],
 ],{total_holds:1,max_tickets_sold_per_occurrence:4,tickets_available:false});
 const q=quota(e);assert.equal(q.eventRemaining,0);assert.equal(q.eventReserved,2);assert.equal(q.label,'Reserviert');
 assert.ok(q.groups.every(g=>g.state==='reserved'&&g.remaining===0));
 assert.equal(isEventSoldOut(e,now),false);
 assert.equal(publicAvailabilityRow(e,e.start.date,4,now).status,'unknown');
 e.tickets_available=true;e.max_tickets_sold_per_occurrence=5;
 const reopened=quota(e);assert.equal(reopened.eventRemaining,1);assert.deepEqual(reopened.groups.map(g=>g.remaining),[1,1]);
 assert.equal(reopened.label,'Pakete');
});
test('mixed hidden and on-sale alternatives never inflate stock; booked hidden packages still occupy the cap',()=>{
 const e=configuredEvent('2027-01-07',[
  ['club','Club',5,[[2,5,0,'hidden'],[1,1]]],
  ['vip','VIP',1,[[0,1]]],
 ]);
 const q=quota(e);assert.equal(q.groups[0].booked,3);assert.equal(q.groups[0].remaining,1);
 assert.equal(q.groups[0].state,'available');
 assert.deepEqual(quotaSegments(q.groups[0]).map(s=>s.kind),['booked','booked','booked','free','unavailable']);
});
test('complete temporary and hidden states are staff-only; inconsistent counts fail safely',()=>{
 const e=configuredEvent('2027-01-07',januaryGroups);
 e.tickets_available=false;assert.equal(quota(e),null);
 for(const t of e.ticket_types)t.status='hidden';
 assert.equal(quota(e).label,'Nicht im Verkauf');
 assert.equal(isEventSoldOut(e,now),false);
 const p=event();p.ticket_types[0].quantity_in_baskets=-1;assert.equal(quota(p),null);
 const r=event();delete r.ticket_types[0].quantity_held;assert.equal(quota(r),null);
});

test('18 December: disabled Club PLUS alternatives keep bookings but contribute no stock',()=>{
  const e=configuredEvent('2026-12-18',[
    ['club','Club',10,[[6,2],[3,1],[1,1]]],
    ['plus','Club PLUS',10,[[2,0],[6,2],[0,4,0,'unavailable'],[1,2,0,'unavailable']]],
    ['premium','Premium',5,[[5,3],[0,4],[0,2]]],
    ['vip','VIP Table',2,[[0,1],[1,1],[1,1],[0,2]]],
  ]);
  const q=quota(e);
  assert.equal(q?.label,'Nur Club PLUS');
  assert.deepEqual(q.groups.map(g=>[g.booked,g.remaining]),[[10,0],[9,1],[5,0],[2,0]]);
  assert.equal(q.groups[1].state,'available');
  assert.equal(isEventSoldOut(e,now),false);
  // A larger cap still cannot expose the disabled 3- and 4-person stock.
  e.ticket_groups[1].max_quantity=15;
  assert.equal(quota(e).groups[1].remaining,2);
  e.ticket_types[4].status='unavailable';
  e.tickets_available='false';
  assert.equal(quota(e).groups[1].remaining,0);
  assert.equal(isEventSoldOut(e,now),false);
  e.tickets_available='true';
  assert.equal(quota(e),null);
  e.ticket_types[4].status='on_sale';
  assert.equal(quota(e).label,'Nur Club PLUS');
  e.ticket_types[4].status='unknown';
  assert.equal(quota(e),null);
});

test('inactive groups distinguish disabled types from hidden ones, including holds and reopening',()=>{
  const e=configuredEvent('2026-12-18',[
    ['club','Club',4,[[1,2,1,'unavailable',1],[0,2,0,'hidden']]],
    ['vip','VIP',1,[[0,1,0,'hidden']]],
  ],{tickets_available:false,total_holds:1});
  const q=quota(e);
  assert.equal(q.label,'Nicht im Verkauf');
  assert.deepEqual(q.groups.map(g=>g.state),['unavailable','hidden']);
  assert.equal(q.groups[0].remaining,0);
  assert.equal(isEventSoldOut(e,now),false);
  e.ticket_types[1].status='on_sale';
  e.tickets_available=true;
  const reopened=quota(e);
  assert.equal(reopened.label,'Nur Club');
  assert.equal(reopened.groups[0].remaining,1);
  e.ticket_types[1].quantity=0;
  e.ticket_types[1].quantity_total=0;
  e.tickets_available=false;
  assert.equal(quota(e).label,'Nicht buchbar');
  assert.equal(isEventSoldOut(e,now),false);
});
