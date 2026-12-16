import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,eligibleEvent,rankRadar,daysUntil} from '../lib/staff/admin/pricing-radar-math.ts';
const today='2026-12-09',now=Date.parse(today+'T12:00:00Z')/1000;
const event=(date='2026-12-30',extra={})=>({id:'ev_test',name:'Jam Session',status:'published',start:{date,unix:Date.parse(date+'T20:00:00Z')/1000},unavailable:'false',tickets_available:'true',hidden:'false',private:'false',...extra});
const tickets=(guests,recent=0)=>Array.from({length:guests},(_,i)=>({id:'it_'+i,event_id:'ev_test',status:'valid',description:'Club 1 Guest',created_at:now-(i<recent?2:8)*86400}));
test('calendar horizon and closed/hidden/cancelled events',()=>{
 assert.equal(daysUntil('2027-01-20',today),42);
 assert.equal(eligibleEvent(event('2027-01-20'),today,now),true);
 assert.equal(eligibleEvent(event('2027-01-21'),today,now),false);
 assert.equal(eligibleEvent(event(today),today,now),false);
 for(const flags of [{unavailable:true},{tickets_available:'false'},{hidden:true},{private:true},{status:'sales_closed'},{status:'draft'},{unavailable_status:'Sold out'},{unavailable_status:'Abgesagt'}]){
  assert.equal(eligibleEvent(event('2026-12-30',flags),today,now),false);
 }
});
test('demand thresholds and operational capacity',()=>{
 assert.equal(assess(event(),tickets(35),today,now).candidate.reason,'Früh stark gebucht');
 assert.equal(assess(event(),tickets(34),today,now).candidate,null);
 assert.equal(assess(event('2026-12-15'),tickets(45),today,now).candidate.reason,'Hohe Nachfrage');
 assert.equal(assess(event('2026-12-12'),tickets(45),today,now).candidate,null);
 assert.equal(assess(event('2026-12-15'),tickets(25,10),today,now).candidate.recent,10);
 assert.equal(assess(event('2026-12-15'),tickets(25,9),today,now).candidate,null);
 assert.equal(assess(event(),tickets(60),today,now).candidate,null);
});
test('count guests by package, deduplicate and reject unknown package sizes',()=>{
 const rows=Array.from({length:9},(_,i)=>({id:'it_'+i,event_id:'ev_test',status:'valid',description:'Club 4 Guests',created_at:now-86400}));
 const candidate=assess(event(),[...rows,rows[0],{...rows[0],id:'void',status:'voided'},{...rows[0],id:'addon',add_on_id:'extra'}],today,now).candidate;
 assert.equal(candidate.guests,36);
 assert.equal(candidate.recent,36);
 assert.equal(assess(event(),[...rows,{...rows[0],id:'unknown',description:'unknown'}],today,now).incomplete,true);
});
test('missing purchase time never appears as zero recent bookings',()=>{
 const rows=tickets(35);delete rows[0].created_at;
 assert.equal(assess(event(),rows,today,now).candidate.recent,null);
});
test('rank limits to five, stable descending guest counts',()=>{
 const rows=Array.from({length:8},(_,i)=>({id:String(i),name:'Event',date:'2026-12-30',days:21,guests:35+i,recent:10,reason:'test'}));
 assert.deepEqual(rankRadar(rows).map(n=>n.guests),[42,41,40,39,38]);
});

test('radar exposes the same booked package mix across categories, excluding voids, add-ons and duplicates',()=>{
 const rows=Array.from({length:10},(_,i)=>({id:'m'+i,event_id:'ev_test',status:'valid',description:i<4?'Club PLUS - 3 Guests':'Club - 4 Guests',created_at:now-86400}));
 const candidate=assess(event(),[...rows,rows[0],{...rows[0],id:'void',status:'voided'},{...rows[0],id:'add',add_on_id:'ao'},{...rows[0],id:'other',event_id:'ev_other'}],today,now).candidate;
 assert.equal(candidate.guests,36);
 assert.deepEqual(candidate.packageMix.map(x=>[x.category,x.guests,x.packages]),[
  ['Club',24,[{size:4,count:6}]],
  ['Club Plus',12,[{size:3,count:4}]],
 ]);
});
