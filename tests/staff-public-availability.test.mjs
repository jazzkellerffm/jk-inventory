import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingState, countPublicGuests, isEventSoldOut, isPublicOccurrence, publicAvailabilityRow, publicCacheSeconds } from '../lib/staff/public-availability.ts';
import { readPublicAvailability } from '../lib/staff/tickets.ts';

const now = Date.parse('2026-12-15T11:00:00Z');
const occurrence = (id='ev_1', extra={}) => ({
  id, name:'Jazz concert', status:'published', start:{date:'2026-12-16',unix:Date.parse('2026-12-16T20:00:00Z')/1000},
  hidden:'false', private:'false', access_code:null, unavailable:'false', tickets_available:'true', ...extra,
});
const row = (n, extra={}) => publicAvailabilityRow(occurrence('ev_1', extra), '2026-12-16', n);
const ticket = (id, description, extra={}) => ({ id, event_id:'ev_1', status:'valid', description, ...extra });
const page = (data, next=null) => Response.json({data, links:{next}});

test('all demand boundaries, including over 60, and coarse public levels', () => {
  for (const [n,status,level] of [[0,'available',0],[29,'available',0],[30,'filling-up',5],[44,'filling-up',5],[45,'high-demand',8],[53,'high-demand',8],[54,'nearly-sold-out',9],[70,'nearly-sold-out',9]]) {
    assert.deepEqual(row(n),{eventId:'ev_1',date:'2026-12-16',status,demandLevel:level,bookable:true});
  }
});
test('explicit sold out, closed, reopened, not-yet-bookable and missing provider flags', () => {
  for (const unavailable of [true,'true']) {
    assert.ok(isEventSoldOut(occurrence('ev_1',{unavailable,unavailable_status:' Fully Booked '})));
    assert.equal(row(null,{unavailable,unavailable_status:'Sold out'}).status,'sold-out');
    assert.equal(row(60,{unavailable,unavailable_status:'Sales closed'}).status,'sales-closed');
  }
  assert.equal(row(60,{status:'sales_closed'}).status,'sales-closed');
  assert.equal(row(60,{unavailable_status:'Sold out',unavailable:false}).status,'nearly-sold-out');
  assert.deepEqual(bookingState(occurrence('ev_1',{tickets_available:'false'})),{status:'unknown',bookable:false});
  assert.deepEqual(bookingState(occurrence('ev_1',{tickets_available:undefined})),{status:'unknown',bookable:null});
  assert.deepEqual(row(null),{eventId:'ev_1',date:'2026-12-16',status:'unknown',demandLevel:null,bookable:true});
});
test('visibility fails closed; only future public occurrences are included', () => {
  assert.ok(isPublicOccurrence(occurrence(),now/1000));
  for (const extra of [{hidden:true},{private:'true'},{access_code:'secret'},{status:'draft'},{private:undefined},{hidden:undefined},{access_code:undefined},{start:{unix:now/1000-1,date:'2026-12-15'}},{id:'es_1'}]) {
    assert.equal(isPublicOccurrence(occurrence('ev_1',extra),now/1000),false);
  }
});
test('packages, singles, VIP and Cremant; duplicate/void/add-on/wrong-event exclusion, no guesses', () => {
  const rows=[ticket('a','Club - 3 Guests'),ticket('b','2 Guests'),ticket('c','1 Guest'),ticket('d','VIP 4 Guests'),ticket('e','Cremant for 2'),
    ticket('a','Club - 3 Guests'),ticket('f','Club 3 Guests',{status:'voided'}),ticket('g','2 Guests',{add_on_id:'ao_1'}),ticket('h','2 Guests',{event_id:'ev_2'})];
  assert.equal(countPublicGuests('ev_1',rows),12);
  assert.equal(countPublicGuests('ev_1',[...rows,ticket('x','Admission')]),null);
  assert.equal(countPublicGuests('ev_1',[]),0);
});
test('entire public snapshot: event and ticket pagination, privacy, Berlin dates, unknown on individual failure, all future dates',async t=>{
  const events=[occurrence('ev_1',{start:{date:'2026-12-16',unix:Date.parse('2026-12-15T23:30:00Z')/1000},revenue:999,secret:'never'}),
    occurrence('ev_2',{hidden:'true'}),occurrence('ev_3',{private:true}),occurrence('ev_4',{access_code:'123'}),
    occurrence('ev_5',{status:'draft'}),occurrence('ev_6',{unavailable:'true',unavailable_status:'Sold out',tickets_available:'false'}),
    occurrence('ev_7',{unavailable:'true',unavailable_status:'Sales closed'}),
    occurrence('ev_8',{start:{date:'2027-05-01',unix:Date.parse('2027-05-01T10:00:00Z')/1000}}),
    occurrence('ev_9',{unavailable_status:'Cancelled'}),occurrence('ev_10',{tickets_available:'false'}),occurrence('ev_11')];
  let eventPages=0, issuedPages=0;
  t.mock.method(globalThis,'fetch',async (input,opts)=>{
    const u=new URL(input);
    assert.equal(opts.headers.Authorization,'Basic '+Buffer.from('test-key:').toString('base64'));
    assert.equal(opts.cache,'no-store');
    if(u.pathname.endsWith('/events')){
      assert.equal(u.searchParams.get('start_at_gte'),String(now/1000));
      eventPages++;
      return u.searchParams.has('starting_after')?page(events.slice(5)):page(events.slice(0,5),'https://api.tickettailor.com/v1/events?starting_after=ev_5');
    }
    assert.ok(u.pathname.endsWith('/issued_tickets'));
    assert.equal(u.searchParams.get('status'),'valid');
    const id=u.searchParams.get('event_id');
    assert.ok(['ev_1','ev_8','ev_11'].includes(id));
    if(id==='ev_8')return new Response('',{status:503});
    if(id==='ev_11')return page([ticket('u','Unknown',{event_id:id})]);
    issuedPages++;
    const rows=Array.from({length:9},(_,i)=>ticket('id_'+i,'3 Guests',{email:'secret@example.test'}));
    return u.searchParams.has('starting_after')?page([rows[0],ticket('final','3 Guests')]):page(rows,'https://api.tickettailor.com/v1/issued_tickets?starting_after=id_8');
  });
  const result=await readPublicAvailability('test-key',now);
  assert.equal(result.updatedAt,new Date(now).toISOString());
  assert.equal(eventPages,2);assert.equal(issuedPages,2);
  assert.deepEqual(result.events.map(x=>[x.eventId,x.status,x.demandLevel,x.bookable]),[
    ['ev_1','filling-up',5,true],['ev_10','unknown',null,false],['ev_11','unknown',null,true],
    ['ev_6','sold-out',10,false],['ev_7','sales-closed',null,false],['ev_8','unknown',null,true],
  ]);
  assert.equal(result.events[0].date,'2026-12-16');
  for(const entry of result.events)assert.deepEqual(Object.keys(entry).sort(),['bookable','date','demandLevel','eventId','status']);
  assert.ok(!JSON.stringify(result).includes('secret'));
});
test('failure of event list or pagination rejects instead of silently publishing empty or partial data',async t=>{
  t.mock.method(globalThis,'fetch',async()=>page([occurrence()],'https://api.tickettailor.com/v1/events?invalid_cursor=1'));
  await assert.rejects(readPublicAvailability('test-key',now),/Incomplete ticket page/);
});
test('stale cutoff and CDN TTL leave room for a 60-second Public cache',()=>{
  const updatedAt=new Date(now).toISOString();
  for(const [age,ttl] of [[0,60],[120000,60],[210000,30],[239000,1],[240000,0],[240001,null],[-1,null]]) {
    assert.equal(publicCacheSeconds(updatedAt,now+age),ttl);
  }
  assert.equal(publicCacheSeconds('invalid',now),null);
});
