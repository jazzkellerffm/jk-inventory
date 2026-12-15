import { packageSize } from "./entitlements";

type Flag = boolean | string | null;
export type TicketEventStatus = {
  status: string;
  unavailable?: Flag;
  unavailable_status?: string | null;
};
export type AvailabilityEvent = TicketEventStatus & {
  id: string;
  name: string;
  start: { date: string; unix: number };
  hidden?: Flag;
  private?: Flag;
  access_code?: string | null;
  tickets_available?: Flag;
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
};
export type PublicAvailability = { updatedAt: string; events: PublicAvailabilityEvent[] };

const yes = (flag?: Flag) => flag === true || flag === "true";
const no = (flag?: Flag) => flag === false || flag === "false";
const reason = (event: TicketEventStatus) => event.unavailable_status?.trim().toLowerCase() ?? "";

// Single source of truth for Staff OS and Public; a full room alone is not Sold Out.
export function isEventSoldOut(event: TicketEventStatus): boolean {
  return yes(event.unavailable) && ["sold out", "fully booked"].includes(reason(event));
}

export function isValidAdmission(ticket: AdmissionTicket, eventId: string): boolean {
  return ticket.event_id === eventId && ticket.status === "valid" && !ticket.add_on_id;
}

export function isPublicOccurrence(event: AvailabilityEvent, now: number): boolean {
  // Fail closed on missing visibility data. The event series ID is not a public occurrence ID.
  return /^ev_\d+$/.test(event.id) && ["published", "close_sales", "sales_closed"].includes(event.status)
    && no(event.hidden) && no(event.private) && (event.access_code === null || event.access_code === "")
    && Number.isFinite(event.start?.unix) && event.start.unix >= now;
}

// A false tickets_available flag by itself is not proof of a manually closed sale or Sold Out.
export function bookingState(event: AvailabilityEvent): { status: "sold-out" | "sales-closed" | "open" | "unknown"; bookable: boolean | null } {
  if (isEventSoldOut(event)) return { status: "sold-out", bookable: false };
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

export function publicAvailabilityRow(event: AvailabilityEvent, date: string, guests: number | null): PublicAvailabilityEvent {
  const base = { eventId: event.id, date };
  const state = bookingState(event);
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
