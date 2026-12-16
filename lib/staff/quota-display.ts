import type { QuotaGroup } from './ticket-quotas';

export type QuotaSegment = { kind: 'booked' | 'free' | 'unavailable'; count: number };

// Draw the actual configured group limit, not a fictional seat or package count.
// A type or shared event limit can make unused group capacity non-bookable.
export function quotaSegments({capacity,booked,remaining}: Pick<QuotaGroup,'capacity'|'booked'|'remaining'>): QuotaSegment[] {
  if (capacity === null || capacity <= 0) return [];
  const occupied=Math.min(capacity,booked);
  const free=Math.min(capacity-occupied,remaining);
  const bands: QuotaSegment[] = [
    {kind:'booked',count:occupied},
    {kind:'free',count:free},
    {kind:'unavailable',count:capacity-occupied-free},
  ];
  // One segment per package for normal Jazzkeller groups; bound DOM size on large events.
  return capacity <= 24
    ? bands.flatMap(band=>Array.from({length:band.count},()=>({kind:band.kind,count:1})))
    : bands.filter(band=>band.count>0);
}
