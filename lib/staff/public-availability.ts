import { ticketDay } from "./ticket-weeks";
import { packageSize } from "./entitlements";

type Flag = boolean | string | null;
type TicketTypeStock = {
  id: string;
  type: string;
  status: string;
  group_id: string | null;
  min_per_order?: number | null;
  max_per_order?: number | null;
  access_code: string | null;
  hide_until: unknown;
  hide_after: unknown;
  quantity: number;
  quantity_total: number;
  quantity_issued: number;
  quantity_held: number;
  quantity_in_baskets: number;
};
type TicketGroupStock = {
  id: string;
  name?: string;
  min_per_order?: number | null;
  max_per_order?: number | null;
  ticket_ids: string[];
  bundle_ids: string[];
  max_quantity: number | null;
};
export type TicketEventStatus = {
  status: string;
  unavailable?: Flag;
  unavailable_status?: string | null;
  available_status?: string | null;
  tickets_available?: Flag;
  hidden?: Flag;
  private?: Flag;
  access_code?: string | null;
  start?: { unix: number };
  end?: { unix: number };
  tickets_available_at?: unknown;
  tickets_unavailable_at?: unknown;
  ticket_types?: TicketTypeStock[];
  ticket_groups?: TicketGroupStock[];
  bundles?: unknown[];
  total_holds?: number;
  total_issued_tickets?: number;
  max_tickets_sold_per_occurrence?: number | null;
};
export type AvailabilityEvent = TicketEventStatus & {
  id: string;
  name: string;
  start: { date: string; unix: number };
};
export type AdmissionTicket = {
  id: string;
  event_id: string;
  status: string;
  description: string;
  add_on_id?: string | null;
};
export type PublicStatus = "available" | "filling-up" | "high-demand" | "nearly-sold-out" | "sold-out" | "sales-closed" | "unknown";
export type PublicAvailabilityEvent = {
  eventId: string;
  date: string;
  status: PublicStatus;
  demandLevel: number | null;
  bookable: boolean | null;
  /** Confirmed bookable tables only. No package breakdown or sales totals. */
  vipTableAvailable?: true;
  vipTablesLeft?: number;
};
export type PublicAvailability = { updatedAt: string; events: PublicAvailabilityEvent[] };

const yes = (flag?: Flag) => flag === true || flag === "true";
const no = (flag?: Flag) => flag === false || flag === "false";
const reason = (event: TicketEventStatus) => typeof event.unavailable_status === "string" ? event.unavailable_status.trim().toLowerCase() : "";

const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const emptyLabel = (value: unknown) => value === null || value === "";
const validId = (value: unknown): value is string => typeof value === "string" && value.length > 0;

// TT uses UTC unix seconds and can return date objects or zone-qualified ISO dates.
// Missing, timezone-less, or malformed windows fail closed instead of being treated as open.
function timestamp(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === "object" && value !== null && "unix" in value) value = value.unix;
  if (count(value) && value < 100_000_000_000) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return ms / 1000;
  }
  return undefined;
}

export function isOpenWindow(from: unknown, through: unknown, now: number): boolean {
  const opening = timestamp(from), closing = timestamp(through);
  return opening !== undefined && closing !== undefined
    && (opening === null || opening <= now) && (closing === null || closing > now);
}

// Proof of permanent package depletion, not a headcount or a temporary availability flag.
// Deliberately fail closed on missing/inconsistent inventory and unsupported sale structures.
function isInventorySoldOut(event: TicketEventStatus, now: number): boolean {
  if (!Number.isFinite(now) || !Number.isFinite(event.start?.unix)
    || (event.start!.unix < now && (!Number.isFinite(event.end?.unix) || event.end!.unix < now))
    || event.status !== "published" || !no(event.unavailable) || !no(event.tickets_available)
    || !emptyLabel(event.unavailable_status) || !emptyLabel(event.available_status)
    || !no(event.hidden) || !no(event.private) || !emptyLabel(event.access_code)
    || !isOpenWindow(event.tickets_available_at, event.tickets_unavailable_at, now)
    || event.total_holds !== 0 || !count(event.total_issued_tickets)
    || !Array.isArray(event.bundles) || event.bundles.length !== 0
    || !Array.isArray(event.ticket_types) || !event.ticket_types.length || !Array.isArray(event.ticket_groups)) return false;

  const types = new Map<string, TicketTypeStock>();
  let totalIssued = 0;
  for (const t of event.ticket_types) {
    if (!t || !validId(t.id) || types.has(t.id) || t.type !== "GA" || t.status !== "on_sale"
      || !emptyLabel(t.access_code) || !isOpenWindow(t.hide_until, t.hide_after, now)
      || (t.group_id !== null && !validId(t.group_id))
      || !count(t.quantity) || !count(t.quantity_total) || !count(t.quantity_issued)
      || t.quantity_held !== 0 || t.quantity_in_baskets !== 0
      || t.quantity + t.quantity_issued !== t.quantity_total) return false;
    types.set(t.id, t);
    totalIssued += t.quantity_issued;
  }
  if (!Number.isSafeInteger(totalIssued) || totalIssued !== event.total_issued_tickets || totalIssued === 0) return false;

  const groups = new Map<string, boolean>();
  const grouped = new Set<string>();
  for (const g of event.ticket_groups) {
    if (!g || !validId(g.id) || groups.has(g.id)
      || !Array.isArray(g.ticket_ids) || !Array.isArray(g.bundle_ids) || g.bundle_ids.length
      || (g.max_quantity !== null && !count(g.max_quantity))) return false;
    let issued = 0;
    for (const id of g.ticket_ids) {
      const t = types.get(id);
      // Cross-check group membership in both directions. No silently omitted ticket type.
      if (!t || t.group_id !== g.id || grouped.has(id)) return false;
      grouped.add(id);
      issued += t.quantity_issued;
    }
    groups.set(g.id, count(g.max_quantity) && g.max_quantity > 0 && issued >= g.max_quantity);
  }
  for (const t of types.values()) {
    if (t.group_id !== null && (!groups.has(t.group_id) || !grouped.has(t.id))) return false;
  }
  return [...types.values()].every(t =>
    (t.quantity_total > 0 && t.quantity_issued === t.quantity_total)
    || (t.group_id !== null && groups.get(t.group_id) === true)
  );
}

// Single source of truth for live Staff OS and Public; historical readers omit now
// so a closed past sales window never rewrites established historical statistics.
export function isEventSoldOut(event: TicketEventStatus, now?: number): boolean {
  return (yes(event.unavailable) && ["sold out", "fully booked"].includes(reason(event)))
    || (now !== undefined && isInventorySoldOut(event, now));
}

export function isValidAdmission(ticket: AdmissionTicket, eventId: string): boolean {
  return ticket.event_id === eventId && ticket.status === "valid" && !ticket.add_on_id;
}

export function isPublicOccurrence(event: AvailabilityEvent, now: number, includeOngoing = false): boolean {
  // Fail closed on missing visibility data. The event series ID is not a public occurrence ID.
  return /^ev_\d+$/.test(event.id) && ["published", "close_sales", "sales_closed"].includes(event.status)
    && no(event.hidden) && no(event.private) && (event.access_code === null || event.access_code === "")
    && Number.isFinite(event.start?.unix) && Math.abs(event.start.unix) <= 8.64e12
    && (event.start.unix >= now || (includeOngoing && ticketDay(event.start.unix) === ticketDay(now)
      && (event.end?.unix == null || event.end.unix > now)));
}

// A false tickets_available flag by itself is not proof of a manually closed sale or Sold Out.
export function bookingState(event: AvailabilityEvent, now = Math.floor(Date.now() / 1000)): { status: "sold-out" | "sales-closed" | "open" | "unknown"; bookable: boolean | null } {
  if (isEventSoldOut(event, now)) return { status: "sold-out", bookable: false };
  if (["close_sales", "sales_closed"].includes(event.status)
    || (yes(event.unavailable) && ["sales closed", "sales are closed", "verkauf geschlossen"].includes(reason(event)))) {
    return { status: "sales-closed", bookable: false };
  }
  if (event.status === "published" && no(event.unavailable) && yes(event.tickets_available)) {
    return { status: "open", bookable: true };
  }
  return { status: "unknown", bookable: yes(event.unavailable) || no(event.tickets_available) ? false : null };
}

// Configurable guest thresholds. Add explicit event overrides here; never infer room capacity
// from package inventory, which is not a person count.
export type DemandThresholds = { fillingUp: number; highDemand: number; nearlySoldOut: number };
export const REGULAR_THRESHOLDS: DemandThresholds = { fillingUp: 30, highDemand: 45, nearlySoldOut: 54 };
const EVENT_THRESHOLDS: Readonly<Record<string, DemandThresholds>> = {};

export function countPublicGuests(eventId: string, tickets: readonly AdmissionTicket[]): number | null {
  let guests = 0;
  const seen = new Set<string>();
  for (const ticket of tickets) {
    if (!ticket.id || typeof ticket.event_id !== "string" || typeof ticket.status !== "string") return null;
    if (!isValidAdmission(ticket, eventId) || seen.has(ticket.id)) continue;
    seen.add(ticket.id);
    const size = packageSize(ticket.description ?? "");
    if (!Number.isSafeInteger(size) || size <= 0) return null;
    guests += size;
  }
  return guests;
}

export function publicAvailabilityRow(event: AvailabilityEvent, date: string, guests: number | null, now = Math.floor(Date.now() / 1000)): PublicAvailabilityEvent {
  const base = { eventId: event.id, date };
  const state = bookingState(event, now);
  if (state.status === "sold-out") return { ...base, status: state.status, demandLevel: 10, bookable: false };
  if (state.status === "sales-closed") return { ...base, status: state.status, demandLevel: null, bookable: false };
  if (state.status !== "open" || guests === null || !Number.isSafeInteger(guests) || guests < 0) {
    return { ...base, status: "unknown", demandLevel: null, bookable: state.bookable };
  }
  const limits = EVENT_THRESHOLDS[event.id] ?? REGULAR_THRESHOLDS;
  // Deliberately coarse levels: expose demand tiers, not an invertible guest count.
  const [status, demandLevel]: [PublicStatus, number] = guests >= limits.nearlySoldOut ? ["nearly-sold-out", 9]
    : guests >= limits.highDemand ? ["high-demand", 8]
    : guests >= limits.fillingUp ? ["filling-up", 5] : ["available", 0];
  return { ...base, status, demandLevel, bookable: true };
}

// Up to four minutes of age at the Staff edge leaves one minute for the Public server cache.
export function publicCacheSeconds(updatedAt: string, now: number): number | null {
  const age = now - Date.parse(updatedAt);
  return !Number.isFinite(age) || age < 0 || age > 240_000
    ? null : Math.min(60, Math.max(0, Math.floor((240_000 - age) / 1000)));
}
