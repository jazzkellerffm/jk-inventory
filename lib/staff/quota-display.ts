import type { QuotaGroup } from './ticket-quotas';

export type QuotaSegment = { kind: 'booked' | 'free' | 'reserved' | 'unavailable'; count: number };

// Draw the actual configured group limit, not a fictional seat or package count.
// A type or shared event limit can make unused group capacity non-bookable.
export function quotaSegments({capacity,booked,remaining,held=0,inBaskets=0}: Pick<QuotaGroup,'capacity'|'booked'|'remaining'|'held'|'inBaskets'>): QuotaSegment[] {
  if (capacity === null || capacity <= 0) return [];
  const occupied=Math.min(capacity,booked);
  const reserved=Math.min(capacity-occupied,held+inBaskets);
  const free=Math.min(capacity-occupied-reserved,remaining);
  const bands: QuotaSegment[] = [
    {kind:'booked',count:occupied},
    {kind:'reserved',count:reserved},
    {kind:'free',count:free},
    {kind:'unavailable',count:capacity-occupied-reserved-free},
  ];
  // One segment per package for normal Jazzkeller groups; bound DOM size on large events.
  return capacity <= 24
    ? bands.flatMap(band=>Array.from({length:band.count},()=>({kind:band.kind,count:1})))
    : bands.filter(band=>band.count>0);
}
