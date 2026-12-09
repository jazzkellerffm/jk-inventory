import 'server-only';
import { privateMemo } from './private-cache';
import { serviceDate } from '../service-day';
import { assess, eligibleEvent, rankRadar, type RadarFeed, type RadarEvent, type RadarTicket, type RadarCandidate } from './pricing-radar-math';
async function pages<T extends {id:string}>(resource:'events'|'issued_tickets',filters:Record<string,string>,auth:string):Promise<T[]> {
 const rows=new Map<string,T>(), cursors=new Set<string>(), query=new URLSearchParams({...filters,limit:'100'});
 for(let page=0;page<150;page++){
  const res=await fetch('https://api.tickettailor.com/v1/'+resource+'?'+query,{headers:{Authorization:auth,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('Ticket Tailor unavailable');
  const body=await res.json();
  if(!Array.isArray(body.data))throw Error('Invalid ticket data');
  for(const row of body.data){if(typeof row?.id!=='string')throw Error('Invalid ticket ID');rows.set(row.id,row);}
  if(!body.links?.next)return [...rows.values()];
  const cursor=new URL(body.links.next,'https://api.tickettailor.com').searchParams.get('starting_after');
  if(!cursor||cursors.has(cursor))throw Error('Incomplete ticket pagination');
  cursors.add(cursor);query.set('starting_after',cursor);
 }
 throw Error('Ticket page limit');
}
export async function readPricingRadar():Promise<RadarFeed>{
 const key=process.env.TICKET_TAILOR_API_KEY?.trim();
 if(!key)throw Error('Ticket Tailor not configured');
 const today=serviceDate(Date.now());
 return privateMemo('pricing-radar:'+today,key,300000,async()=>{
  const now=Math.floor(Date.now()/1000), auth='Basic '+Buffer.from(key+':').toString('base64');
  // Full catalogue: the provider's date filter can omit recurring occurrences.
  const events=(await pages<RadarEvent>('events',{},auth)).filter(e=>eligibleEvent(e,today,now));
  const candidates:RadarCandidate[]=[];let skipped=0;
  for(let i=0;i<events.length;i+=3){
   const results=await Promise.allSettled(events.slice(i,i+3).map(async event=>assess(event,await pages<RadarTicket>('issued_tickets',{event_id:event.id,status:'valid'},auth),today,now)));
   for(const result of results){
    if(result.status==='rejected'){skipped++;continue;}
    if(result.value.incomplete)skipped++;
    if(result.value.candidate)candidates.push(result.value.candidate);
   }
  }
  return {asOf:now*1000,candidates:rankRadar(candidates),skipped};
 });
}
