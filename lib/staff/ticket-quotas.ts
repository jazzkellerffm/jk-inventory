import { isEventSoldOut, isOpenWindow, isPublicOccurrence, type AvailabilityEvent } from './public-availability';

import { summarizePackageSizes, validBookedPackages, type BookedPackageTicket, type PackageMix } from './service-ticket-summary';

export type QuotaGroup = { mix?: PackageMix; id: string; label: string; booked: number; capacity: number | null; remaining: number };
export type TicketQuota = { label: string; groups: QuotaGroup[]; eventRemaining: number | null };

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
    || event.total_holds !== 0 || !count(event.total_issued_tickets)
    || !Array.isArray(event.bundles) || event.bundles.length !== 0
    || !Array.isArray(event.ticket_types) || !event.ticket_types.length
    || !Array.isArray(event.ticket_groups) || !event.ticket_groups.length) return null;

  const eventCap = event.max_tickets_sold_per_occurrence;
  if (eventCap !== null && !count(eventCap)) return null;
  const eventRemaining = eventCap === null ? null : Math.max(0, eventCap - event.total_issued_tickets);
  const types = new Map<string, NonNullable<AvailabilityEvent['ticket_types']>[number]>();
  let issuedTotal = 0;
  for (const t of event.ticket_types) {
    // Do not guess about timed, restricted, reserved seating, ungrouped or multi-package
    // minimum sales. Ignore temporary holds/baskets until the next complete snapshot.
    if (!t || !id(t.id) || types.has(t.id) || !id(t.group_id) || t.type !== 'GA' || t.status !== 'on_sale'
      || !empty(t.access_code) || !isOpenWindow(t.hide_until, t.hide_after, now)
      || (t.min_per_order !== null && t.min_per_order !== 1)
      || (t.max_per_order !== null && (!count(t.max_per_order) || t.max_per_order < 1))
      || !count(t.quantity) || !count(t.quantity_total) || !count(t.quantity_issued)
      || t.quantity_held !== 0 || t.quantity_in_baskets !== 0
      || t.quantity + t.quantity_issued !== t.quantity_total) return null;
    types.set(t.id, t);
    issuedTotal += t.quantity_issued;
  }
  if (!count(issuedTotal) || issuedTotal !== event.total_issued_tickets) return null;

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
    let booked = 0, stock = 0;
    for (const typeId of g.ticket_ids) {
      const t = types.get(typeId);
      if (!t || t.group_id !== g.id || grouped.has(typeId)) return null;
      grouped.add(typeId);
      booked += t.quantity_issued;
      stock += t.quantity;
    }
    if (!count(booked) || !count(stock)) return null;
    // Types share one package pool. A group's remainder is never the sum of its
    // individual alternatives if a shared cap (or event-wide cap) is lower.
    const groupRemaining = g.max_quantity === null ? stock : Math.min(stock, Math.max(0, g.max_quantity - booked));
    const remaining = eventRemaining === null ? groupRemaining : Math.min(groupRemaining, eventRemaining);
    // Match the exact Ticket Tailor group by ticket type ID, not display names.
    const groupTickets = admissions?.filter(t=>t.ticket_type_id && g.ticket_ids.includes(t.ticket_type_id));
    const mix = groupTickets?.length === booked ? summarizePackageSizes(groupTickets.map(t=>t.description??'')) : undefined;
    groups.push({ id: g.id, label: groupLabel(g.name), booked, capacity: g.max_quantity, remaining, ...(mix && {mix}) });
  }
  if (grouped.size !== types.size) return null;

  const available = groups.filter(g => g.remaining > 0);
  // Event-wide flag must agree with the computed stock. No misleading partial badge.
  if (yes(event.tickets_available) !== (available.length > 0)) return null;
  if (available.length === groups.length) return null;
  const label = available.length === 0 ? 'Kontingent voll' : available.length === 1 ? 'Nur ' + available[0].label : 'Limited';
  return { label, groups, eventRemaining };
}
