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
      assert.equal(u.searchParams.get('start_at_gte'),String(now/1000 - 25*3600));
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

// Real 17 December stock pattern, reduced to non-personal inventory fields.
// Individual 3/4-guest products still have stock; their shared pool is full.
const stockType = (id, issued, remaining, group_id=null, extra={}) => ({
  id,type:'GA',status:'on_sale',group_id,access_code:null,hide_until:null,hide_after:null,
  quantity:remaining,quantity_total:issued+remaining,quantity_issued:issued,quantity_held:0,quantity_in_baskets:0,...extra
});
const fullGroups = () => ({
  unavailable_status:null,available_status:null,tickets_available:'false',
  tickets_available_at:null,tickets_unavailable_at:null,total_holds:0,total_issued_tickets:27,bundles:[],
  ticket_types:[
    stockType('c1',2,0,'club'),stockType('c2',13,0,'club'),stockType('c3',3,1,'club'),stockType('c4',0,3,'club'),
    stockType('p2',8,0,'premium'),stockType('p3',0,3,'premium'),stockType('p4',0,3,'premium'),
    stockType('v2',0,2,'vip'),stockType('v3',0,2,'vip'),stockType('v4',1,0,'vip'),
  ],
  ticket_groups:[
    {id:'club',max_quantity:18,ticket_ids:['c1','c2','c3','c4'],bundle_ids:[]},
    {id:'premium',max_quantity:8,ticket_ids:['p2','p3','p4'],bundle_ids:[]},
    {id:'vip',max_quantity:1,ticket_ids:['v2','v3','v4'],bundle_ids:[]},
  ],
});
const full = (extra={}) => occurrence('ev_9517103',{
  start:{date:'2026-12-17',unix:Date.parse('2026-12-17T20:00:00Z')/1000},...fullGroups(),...extra,
});
const isAuto = event => isEventSoldOut(event,now/1000);
const asPublic = (event,guests=57) => publicAvailabilityRow(event,event.start.date,guests,now/1000);

test('17 December: all three shared package limits exhausted, individual type stock is not bookable', () => {
  const event=full();
  assert.ok(event.ticket_types.some(t=>t.quantity>0));
  assert.equal(isAuto(event),true);
  assert.deepEqual(asPublic(event),{eventId:'ev_9517103',date:'2026-12-17',status:'sold-out',demandLevel:10,bookable:false});
  assert.equal(asPublic(event,null).status,'sold-out','independent of headcount');
  assert.equal(isEventSoldOut(event),false,'historical explicit-only statistics unchanged');
  assert.equal(asPublic(full({status:'sales_closed'})).status,'sales-closed');
  assert.equal(asPublic(full({unavailable:true,unavailable_status:'Sales closed'})).status,'sales-closed');
});
test('reopened shared pool changes immediately to open demand when TT confirms bookability', () => {
  const event=full();event.ticket_groups[0].max_quantity=19;
  assert.equal(asPublic(event).status,'unknown','a contradictory unavailable flag is not Sold Out');
  event.tickets_available='true';
  assert.equal(isAuto(event),false);
  assert.deepEqual(asPublic(event),{eventId:'ev_9517103',date:'2026-12-17',status:'nearly-sold-out',demandLevel:9,bookable:true});
});
test('standalone type capacity can be proven sold; zero allocated inventory is not a sold ticket', () => {
  const event=full({ticket_types:[stockType('a',12,0)],ticket_groups:[],total_issued_tickets:12});
  assert.equal(asPublic(event,24).status,'sold-out');
  event.ticket_types.push(stockType('b',0,0));
  assert.equal(asPublic(event,24).status,'unknown');
  event.ticket_types[1]=stockType('b',0,1);
  assert.equal(asPublic(event,24).status,'unknown');
});
test('temporary holds, baskets, not-started/ended windows, unlisted types and incomplete inventory never imply sold-out', () => {
  const cases=[
    e=>{e.total_holds=1}, e=>{e.ticket_types[0].quantity_held=1}, e=>{e.ticket_types[0].quantity_in_baskets=1},
    e=>{e.tickets_available_at=now/1000+3600}, e=>{e.tickets_unavailable_at=now/1000-1},
    e=>{e.tickets_available_at='2026-12-16T12:00:00+01:00'}, e=>{e.tickets_available_at='2026-12-15 09:00:00'},
    e=>{delete e.tickets_available_at}, e=>{e.ticket_types[0].hide_until={unix:now/1000+3600}},
    e=>{e.ticket_types[0].hide_after=now/1000-1}, e=>{e.ticket_types[0].status='off_sale'},
    e=>{e.ticket_types[0].access_code='secret'}, e=>{e.ticket_types[0].type='reserved_seating'},
    e=>{e.ticket_groups[0].ticket_ids.pop()}, e=>{e.ticket_groups[0].ticket_ids.push('missing')},
    e=>{e.ticket_groups[0].max_quantity=null},e=>{e.ticket_groups[0].max_quantity=0},
    e=>{e.ticket_groups[0].bundle_ids.push('bundle')}, e=>{e.bundles.push({id:'bundle'})},
    e=>{e.total_issued_tickets=26},e=>{delete e.total_issued_tickets},e=>{e.ticket_types[0].quantity_total=999},
    e=>{e.ticket_types[0].quantity_issued='2'},e=>{e.ticket_types.push(e.ticket_types[0])},e=>{delete e.ticket_types},
    e=>{e.unavailable_status='Some technical issue'},e=>{e.available_status='Coming soon'},
    e=>{e.hidden='true'},e=>{e.start.unix=now/1000-1},
  ];
  for (const [i,change] of cases.entries()) {
    const event=full();change(event);
    assert.deepEqual(bookingState(event,now/1000),{status:'unknown',bookable:false},'case '+i);
  }
  const event=full({tickets_available_at:{unix:now/1000-1},tickets_unavailable_at:'2026-12-17T19:00:00Z'});
  assert.equal(isAuto(event),true,'known open time window is supported');
  const ongoing=full({start:{date:'2026-12-15',unix:now/1000-1},end:{unix:now/1000+3600}});
  assert.equal(isAuto(ongoing),true,'Staff Showtime keeps its inferred badge during ongoing show if open window is confirmed');
});
test('public snapshot and Staff ticket feed share the proof; re-opening clears both on next refresh',async t=>{
  const {readTicketFeed}=await import('../lib/staff/tickets.ts');
  const {showtime}=await import('../lib/staff/showtime.ts');
  let clock=now,event=full(),issuedReads=0;
  t.mock.method(Date,'now',()=>clock);
  const rows=[...Array(2).fill(1),...Array(13).fill(2),...Array(3).fill(3),...Array(8).fill(2),4].map((n,i)=>({
    id:'it_'+i,event_id:event.id,description:n+' Guests',status:'valid',created_at:now/1000-30,
  }));
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input);
    if(u.pathname==='/v1/events')return page([event]);
    if(u.pathname==='/v1/issued_tickets'){issuedReads++;return page(rows);}
    if(u.pathname==='/v2/orders')return page([]);
    throw new Error('Unexpected request');
  });
  const first=await readPublicAvailability('public-and-staff-test',clock);
  assert.equal(first.events[0].status,'sold-out');
  assert.equal(issuedReads,0,'public sold-out projection uses existing inventory metadata only');
  let feed=await readTicketFeed('public-and-staff-test');
  assert.equal(feed.nights[0].guests,57);assert.equal(feed.nights[0].soldOut,true);
  assert.equal(showtime(feed.nights,clock).percent,100);
  event.ticket_groups[0].max_quantity++;event.tickets_available='true';clock+=61_000;
  const second=await readPublicAvailability('public-and-staff-test',clock);
  assert.equal(second.events[0].status,'nearly-sold-out');
  feed=await readTicketFeed('public-and-staff-test');
  assert.equal(feed.nights[0].soldOut,false);assert.equal(showtime(feed.nights,clock).percent,95);
});

test('retain public sellouts during the show and exclude earlier endings and previous Berlin days', async t => {
  for (const [day, zone] of [['2026-12-17','+01:00'], ['2027-07-14','+02:00']]) {
    const at = time => Date.parse(day+'T'+time+zone)/1000;
    const event = occurrence('ev_9517103', {
      start:{date:day,unix:at('21:00')}, unavailable:true, unavailable_status:'Sold out',
    });
    const clock = at('22:22');
    assert.equal(isPublicOccurrence(event, clock, true), true);
    assert.equal(isPublicOccurrence({...event,private:true}, clock, true), false);
    assert.equal(isPublicOccurrence({...event,end:{unix:clock}}, clock, true), false);
    assert.equal(isPublicOccurrence(event, at('23:59:59')+1, true), false);
    assert.equal(isPublicOccurrence(event, at('23:59:59')+7201, true), false);
    t.mock.method(globalThis,'fetch',async url=>{
      const from=Number(new URL(url).searchParams.get('start_at_gte'));
      return page(event.start.unix>=from?[event]:[]);
    });
    const feed = await readPublicAvailability('test',clock*1000);
    assert.deepEqual(feed.events,[{eventId:event.id,date:day,status:'sold-out',demandLevel:10,bookable:false}]);
    t.mock.restoreAll();
  }
});
