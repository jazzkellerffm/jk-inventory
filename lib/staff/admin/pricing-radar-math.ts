import { packageSize } from '../entitlements';
import { serviceTicketSummary, validBookedPackages, type CategoryPackageMix } from '../service-ticket-summary';
import { isCancelledEvent, type BattleEvent } from '../battle-math';
export const planningGuests = 60;
export const horizonDays = 42;
const dayMs = 86400000;
type Flag = boolean | string | null;
export type RadarEvent = BattleEvent & { unavailable?: Flag; tickets_available?: Flag; hidden?: Flag; private?: Flag };
export type RadarTicket = { id: string; event_id: string; status: string; description?: string; add_on_id?: string; created_at?: number };
export type RadarCandidate = { id: string; name: string; date: string; days: number; guests: number; recent: number | null; reason: string; packageMix: CategoryPackageMix[] };
export type RadarFeed = { asOf: number; candidates: RadarCandidate[]; skipped: number };
const yes = (value: Flag | undefined) => value === true || value === 'true';
const no = (value: Flag | undefined) => value === false || value === 'false';
export function daysUntil(date: string, today: string) {
 return Math.round((Date.parse(date+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/dayMs);
}
export function eligibleEvent(event: RadarEvent, today: string, now: number) {
 const days = daysUntil(event.start?.date, today);
 return Number.isInteger(days) && days > 0 && days <= horizonDays &&
  Number.isFinite(event.start?.unix) && event.start.unix > now &&
  event.status === 'published' && !isCancelledEvent(event) &&
  no(event.unavailable) && yes(event.tickets_available) && no(event.hidden) && !yes(event.private) &&
  !/sold out|fully booked|ausverkauft|sales closed/i.test(event.unavailable_status ?? '');
}
export function assess(event: RadarEvent, tickets: RadarTicket[], today: string, now: number): {candidate: RadarCandidate|null; incomplete: boolean} {
 if (!eligibleEvent(event,today,now)) return {candidate:null,incomplete:false};
 const valid = validBookedPackages(event.id,tickets);
 let guests=0,recent=0,unknown=false,unknownTime=false;
 for (const ticket of valid) {
  const size=packageSize(ticket.description??'');
  if (!Number.isSafeInteger(size)||size<=0) {unknown=true;continue;}
  guests+=size;
  if (typeof ticket.created_at!=='number'||!Number.isFinite(ticket.created_at)||ticket.created_at<=0||ticket.created_at>now) unknownTime=true;
  else if (ticket.created_at>now-7*86400) recent+=size;
 }
 if (unknown) return {candidate:null,incomplete:true};
 const days=daysUntil(event.start.date,today);
 if (guests>=planningGuests) return {candidate:null,incomplete:false};
 const early=guests>=35&&days>14;
 const busy=guests>=45&&days>3;
 const momentum=!unknownTime&&recent>=10&&guests>=25&&days>3;
 if (!early&&!busy&&!momentum) return {candidate:null,incomplete:unknownTime};
 return {candidate:{id:event.id,name:event.name,date:event.start.date,days,guests,recent:unknownTime?null:recent,
  packageMix:serviceTicketSummary(valid.map(t=>t.description??'')),reason:early?'Früh stark gebucht':busy?'Hohe Nachfrage':'Starker Zuwachs in 7 Tagen'},incomplete:false};
}
export function rankRadar(candidates: RadarCandidate[]) {
 return [...candidates].sort((a,b)=>b.guests-a.guests||(b.recent??-1)-(a.recent??-1)||b.days-a.days||a.id.localeCompare(b.id)).slice(0,5);
}
