import { isEventSoldOut, isOpenWindow, isPublicOccurrence, type AvailabilityEvent } from './public-availability';

import { summarizePackageSizes, validBookedPackages, type BookedPackageTicket, type PackageMix } from './service-ticket-summary';

export type QuotaGroupState = 'available' | 'exhausted' | 'hidden' | 'unavailable' | 'reserved';
export type QuotaGroup = { mix?: PackageMix; state?: QuotaGroupState; inBaskets?: number; held?: number; id: string; label: string; booked: number; capacity: number | null; remaining: number };
export type TicketQuota = { label: string; groups: QuotaGroup[]; eventRemaining: number | null; eventReserved?: number };

const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const empty = (value: unknown) => value === null || value === '';
const yes = (value: unknown) => value === true || value === 'true';
const no = (value: unknown) => value === false || value === 'false';

function groupLabel(name: string) {
  const label = name.trim();
  if (/^club\s*(plus|\+)$/i.test(label)) return 'Club PLUS';
  if (/^vip(?:\s+table)?$/i.test(label)) return 'VIP';
  if (/^club$/i.test(label)) return 'Club';
  if (/^premium$/i.test(label)) return 'Premium';
  return label;
}

// Staff-only advisory, not a room-capacity estimate or a new Sold out decision.
// A partial or contradictory inventory snapshot must not turn into a warning.
export function ticketQuota(event: AvailabilityEvent, now: number, tickets?: readonly BookedPackageTicket[]): TicketQuota | null {
  if (!Number.isFinite(now) || !isPublicOccurrence(event, now) || event.status !== 'published'
    || !no(event.unavailable) || !(yes(event.tickets_available) || no(event.tickets_available))
    || !empty(event.unavailable_status) || !empty(event.available_status) || isEventSoldOut(event, now)
    || !isOpenWindow(event.tickets_available_at, event.tickets_unavailable_at, now)
    || !count(event.total_holds) || !count(event.total_issued_tickets)
    || !Array.isArray(event.bundles) || event.bundles.length !== 0
    || !Array.isArray(event.ticket_types) || !event.ticket_types.length
    || !Array.isArray(event.ticket_groups) || !event.ticket_groups.length) return null;

  const eventCap = event.max_tickets_sold_per_occurrence;
  if (eventCap !== null && !count(eventCap)) return null;
  const types = new Map<string, NonNullable<AvailabilityEvent['ticket_types']>[number]>();
  let issuedTotal = 0, heldTotal = 0, basketsTotal = 0;
  for (const t of event.ticket_types) {
    // Hidden and unavailable types still consume the shared cap through bookings
    // and reservations. Only on_sale types contribute stock below.
    if (!t || !id(t.id) || types.has(t.id) || !id(t.group_id) || t.type !== 'GA'
      || (t.status !== 'on_sale' && t.status !== 'hidden' && t.status !== 'unavailable')
      || !empty(t.access_code) || !isOpenWindow(t.hide_until, t.hide_after, now)
      || (t.min_per_order !== null && t.min_per_order !== 1)
      || (t.max_per_order !== null && (!count(t.max_per_order) || t.max_per_order < 1))
      || !count(t.quantity) || !count(t.quantity_total) || !count(t.quantity_issued)
      || !count(t.quantity_held) || !count(t.quantity_in_baskets)
      || t.quantity + t.quantity_issued + t.quantity_held + t.quantity_in_baskets !== t.quantity_total) return null;
    types.set(t.id, t);
    issuedTotal += t.quantity_issued;
    heldTotal += t.quantity_held;
    basketsTotal += t.quantity_in_baskets;
  }
  if (!count(issuedTotal) || issuedTotal !== event.total_issued_tickets || !count(heldTotal) || !count(basketsTotal)
    || (event.total_holds > 0) !== (heldTotal > 0)) return null;
  const eventReserved = heldTotal + basketsTotal;
  if (!count(eventReserved)) return null;
  const eventRemaining = eventCap === null ? null : Math.max(0, eventCap - issuedTotal - eventReserved);

  const admissions = tickets && validBookedPackages(event.id,tickets);
  const groups: QuotaGroup[] = [];
  const groupIds = new Set<string>(), grouped = new Set<string>();
  for (const g of event.ticket_groups) {
    if (!g || !id(g.id) || groupIds.has(g.id) || typeof g.name !== 'string' || !g.name.trim()
      || !Array.isArray(g.ticket_ids) || !g.ticket_ids.length || !Array.isArray(g.bundle_ids) || g.bundle_ids.length
      || (g.max_quantity !== null && !count(g.max_quantity))
      || (g.min_per_order !== null && g.min_per_order !== 1)
      || (g.max_per_order !== null && (!count(g.max_per_order) || g.max_per_order < 1))) return null;
    groupIds.add(g.id);
    let booked = 0, stock = 0, held = 0, inBaskets = 0, activeReserved = 0;
    let hasOpen = false, hasUnavailable = false;
    for (const typeId of g.ticket_ids) {
      const t = types.get(typeId);
      if (!t || t.group_id !== g.id || grouped.has(typeId)) return null;
      grouped.add(typeId);
      booked += t.quantity_issued;
      held += t.quantity_held;
      inBaskets += t.quantity_in_baskets;
      if (t.status === 'unavailable') hasUnavailable = true;
      if (t.status === 'on_sale') {
        hasOpen = true;
        stock += t.quantity;
        activeReserved += t.quantity_held + t.quantity_in_baskets;
      }
    }
    if (!count(booked) || !count(stock) || !count(held) || !count(inBaskets) || !count(activeReserved)) return null;
    // Types share one package pool. A group's remainder is never the sum of its
    // individual alternatives if a shared cap (or event-wide cap) is lower.
    const groupRemaining = g.max_quantity === null ? stock : Math.min(stock, Math.max(0, g.max_quantity - booked - held - inBaskets));
    const remaining = eventRemaining === null ? groupRemaining : Math.min(groupRemaining, eventRemaining);
    // Compare with the hypothetical stock after all temporary reservations are released,
    // without calling such stock free today. This also handles a shared event cap.
    const potentialStock = stock + activeReserved;
    const potentialGroup = g.max_quantity === null ? potentialStock : Math.min(potentialStock, Math.max(0, g.max_quantity - booked));
    const potential = eventCap === null ? potentialGroup : Math.min(potentialGroup, Math.max(0, eventCap - issuedTotal));
    const state: QuotaGroupState = !hasOpen ? (hasUnavailable ? 'unavailable' : 'hidden')
      : remaining > 0 ? 'available' : potential > 0 ? 'reserved' : 'exhausted';
    // Match the exact Ticket Tailor group by ticket type ID, not display names.
    const groupTickets = admissions?.filter(t=>t.ticket_type_id && g.ticket_ids.includes(t.ticket_type_id));
    const mix = groupTickets?.length === booked ? summarizePackageSizes(groupTickets.map(t=>t.description??'')) : undefined;
    groups.push({ id: g.id, label: groupLabel(g.name), booked, capacity: g.max_quantity, remaining, state, held, inBaskets, ...(mix && {mix}) });
  }
  if (grouped.size !== types.size) return null;

  const available = groups.filter(g => g.remaining > 0);
  const offSale = (g: QuotaGroup) => g.state === 'hidden' || g.state === 'unavailable';
  // Event-wide flag must agree with the computed stock. No misleading partial badge.
  if (yes(event.tickets_available) !== (available.length > 0)) return null;
  const label = available.length === groups.length ? 'Pakete'
    : available.length === 1 ? 'Nur ' + available[0].label
    : available.length > 1 ? 'Limited'
    : groups.some(g=>g.state==='reserved') ? 'Reserviert'
    : groups.every(offSale) ? 'Nicht im Verkauf'
    : groups.some(offSale) ? 'Nicht buchbar'
    : 'Kontingent voll';
  return { label, groups, eventRemaining, eventReserved };
}

