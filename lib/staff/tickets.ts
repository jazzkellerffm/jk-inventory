import "server-only";
import { readOrders, readOrder } from "./ticket-orders";
import { purchasedTickets, purchaseTime, purchaseWindow, summarizePurchases, type TicketActivity } from "./ticket-activity";
import { serviceDate, serviceStart } from "./service-day";
import {ticketDay, weekDay} from "./ticket-weeks";
import { ticketCategory, includedDrinks, packageSize, paidSupply, type Supply } from "./entitlements";
import { bookingState, countPublicGuests, isEventSoldOut, isPublicOccurrence, isValidAdmission, publicAvailabilityRow, type AvailabilityEvent, type PublicAvailability, type PublicAvailabilityEvent } from "./public-availability";

import { ticketQuota, type TicketQuota } from "./ticket-quotas";

import { serviceTicketSummary, validBookedPackages, type CategoryPackageMix } from "./service-ticket-summary";

type EventRow = AvailabilityEvent;
type Ticket = { id: string; event_id: string; description: string; status: string; add_on_id?: string; ticket_type_id?: string; created_at: number };
export type TicketNight = { soldOut?: boolean; quota?: TicketQuota; packageMix?: CategoryPackageMix[]; id: string; name: string; start: number; guests: number; recent: number; drinks: number; unknown: number };
export type NightCounts = { soldOut: number; busy: number; half: number; quiet: number; unclear: number };
export type BookingAlert = { id: string; at: number; label: string; eventId?: string; eventDate?: string; eventName?: string };
type BookingLine = { ticket: string; eventId?: string; event?: string; date?: string };
export type TicketFeed = { ticketActivity?: TicketActivity; monthlyGuests: { count: number; unknownPackages: number }; bookingDay?: { count: number; recent: { id: string; at: number; lines: BookingLine[] }[] }; bookingAlerts?: BookingAlert[]; monthlyNights?: NightCounts; foodPreorders?: number | null; asOf: number; nights: TicketNight[]; monthlyCategories: Record<ReturnType<typeof ticketCategory>, number>; monthlyTables: { vip: number; worldstar: number } };

async function pages<T extends { id: string }>(resource: "events" | "issued_tickets", filters: Record<string,string>, auth: string, signal?: AbortSignal) {
  const rows = new Map<string,T>();
  const query = new URLSearchParams({ ...filters, limit: "100" });
  while (true) {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(6000);
    const response = await fetch("https://api.tickettailor.com/v1/" + resource + "?" + query, {
      headers: { Authorization: auth, Accept: "application/json" }, cache: "no-store", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) throw new Error("Ticket Tailor unavailable");
    const page: {data:T[]; links:{next:string|null}} = await response.json();
    for (const row of page.data) rows.set(row.id,row);
    if (!page.links.next) return [...rows.values()];
    const cursor = new URL(page.links.next, "https://api.tickettailor.com").searchParams.get("starting_after");
    if (!cursor || query.get("starting_after") === cursor) throw new Error("Incomplete ticket page");
    query.set("starting_after",cursor);
  }
}

// World Star VIP and the different table sizes usually share one VIP Table pool.
// A sold-out size still occupies its share, but cannot supply another table.
function bookableVipTables(event: AvailabilityEvent, now: number) {
  const types = event.ticket_types;
  if (!Array.isArray(types)) return 0;
  const stock = types.some(t => t?.status === "sold_out")
    ? { ...event, ticket_types: types.map(t => t?.status === "sold_out" ? { ...t, status: "unavailable" } : t) }
    : event;
  const quota = ticketQuota(stock, now);
  if (!quota) return 0;
  // Count each shared pool once. Separate VIP pools still share the event limit.
  let tables = 0;
  for (const group of quota.groups) {
    if (group.state === "available" && /^(?:world[\s-]*stars?\s+)?vip(?:\s+table)?$/i.test(group.label)) {
      tables += group.remaining;
    }
  }
  return Math.min(tables, quota.eventRemaining ?? tables);
}

// Public-only projection: reuse TT pagination and package logic without loading orders,
// service plans, booking alerts, or the private monthly feed. No raw ticket data is returned.
export async function readPublicAvailability(key: string, now = Date.now()): Promise<PublicAvailability> {
  const { isCancelledEvent } = await import("./battle-math");
  const started = Math.floor(now / 1000);
  const auth = "Basic " + Buffer.from(key + ":").toString("base64");
  const signal = AbortSignal.timeout(22_000);
  // A Frankfurt calendar day can last 25 hours. Filter by local date below.
  const events = (await pages<AvailabilityEvent>("events", { start_at_gte: String(started - 25 * 3600) }, auth, signal))
    .filter(event => isPublicOccurrence(event, started, true) && !isCancelledEvent(event))
    .sort((a, b) => a.start.unix - b.start.unix || a.id.localeCompare(b.id));
  const rows: PublicAvailabilityEvent[] = [];
  // Bound TT concurrency and keep slow or incomplete guest reads local to the affected event.
  for (let offset = 0; offset < events.length; offset += 4) {
    rows.push(...await Promise.all(events.slice(offset, offset + 4).map(async event => {
      let guests: number | null = null;
      if (bookingState(event, started).status === "open" && !signal.aborted) {
        try {
          const tickets = await pages<Ticket>("issued_tickets", { event_id: event.id, status: "valid" }, auth, signal);
          guests = countPublicGuests(event.id, tickets);
        } catch { /* Unknown is safer than an invented demand level. */ }
      }
      const row = publicAvailabilityRow(event, ticketDay(event.start.unix), guests, started);
      if (row.bookable && row.status !== "unknown") {
        const tables = bookableVipTables(event, started);
        if (tables > 0 && Number.isSafeInteger(tables)) {
          row.vipTableAvailable = true;
          row.vipTablesLeft = tables;
        }
      }
      return row;
    })));
  }
  // Timestamp the beginning of the snapshot, not its final response.
  return { updatedAt: new Date(now).toISOString(), events: rows };
}

// Only needed when the snack comparison is open. Keep this independent of live ticket polling.
export async function readBookedGuestsByDate(key: string, from: string, through: string) {
  const { partitionPerformanceEvents } = await import("./battle-math");
  const auth = "Basic " + Buffer.from(key + ":").toString("base64");
  const signal = AbortSignal.timeout(12000);
  const events = await pages<EventRow>("events", {}, auth, signal);
  const { active } = partitionPerformanceEvents(events.filter(event =>
    event.start?.date >= from && event.start.date <= through
  ));
  const counts = new Map<string, number | null>();
  for (let i = 0; i < active.length; i += 3) {
    await Promise.all(active.slice(i, i + 3).map(async event => {
      const date = event.start.date;
      const tickets = await pages<Ticket>("issued_tickets", { event_id: event.id, status: "valid" }, auth, signal);
      if (counts.get(date) === null) return;
      let guests = counts.get(date) ?? 0;
      for (const ticket of tickets) {
        if (!isValidAdmission(ticket, event.id)) continue;
        const size = packageSize(ticket.description ?? "");
        if (!size) {
          counts.set(date, null);
          return;
        }
        guests += size;
      }
      counts.set(date, guests);
    }));
  }
  return counts;
}

// Historical orders change much less frequently than the live booking alerts.
let activityCache: { auth: string; start: number; until: number; data: Promise<TicketActivity> } | undefined;
function readTicketActivity(auth: string, now: number) {
  const { dates, start } = purchaseWindow(now);
  if (activityCache?.auth === auth && activityCache.start === start && now < activityCache.until) {
    return activityCache.data;
  }
  const data = readOrders<ServiceOrder>({
    created_at_gte: String(start), created_at_lte: String(now),
  }, auth).then(orders => summarizePurchases(orders, dates, now));
  activityCache = { auth, start, until: now + 300, data };
  data.catch(() => { if (activityCache?.data === data) activityCache = undefined; });
  return data;
}

async function collect(key: string, now: number, serviceDay: string): Promise<TicketFeed> {
  const start=weekDay(now,0), end=weekDay(now,28);
  const month = ticketDay(now).slice(0, 7);
  const monthlyGuests = { count: 0, unknownPackages: 0 };
  const monthlyCategories = { Club: 0, "Club Plus": 0, Premium: 0, VIP: 0, "Worldstar VIP": 0, "Weitere Tickets": 0 };
  const auth = "Basic " + Buffer.from(key + ":").toString("base64");
  const activity = readTicketActivity(auth, now).catch(() => undefined);
  const allEvents = await pages<EventRow>("events",{},auth);
  const events = allEvents
    .filter(e => e.start?.date && (e.start.date.startsWith(serviceDay.slice(0, 7)) || e.start.date.startsWith(month) || (e.start.date >= start && e.start.date < end)) && ["published","close_sales","sales_closed"].includes(e.status))
    .sort((a,b)=>a.start.unix-b.start.unix);
  const bookings = await recentBookings(auth, now, new Map(allEvents.map(event => [event.id, event]))).catch(() => undefined);
  const nights = [];
  const completed = new Map<string, {soldOut: boolean; guests: number; unknown: number}>();
  for (const event of events) {
    const tickets = await pages<Ticket>("issued_tickets",{event_id:event.id,status:"valid"},auth);
    let guests = 0, recent = 0, drinks = 0, unknown = 0;
    for (const ticket of tickets) {
      if (!isValidAdmission(ticket, event.id)) continue;
      if (event.start.date.startsWith(month)) monthlyCategories[ticketCategory(ticket.description ?? "")]++;
      const size = packageSize(ticket.description ?? "");
      drinks += includedDrinks(ticket.description ?? "");
      if (!size) { unknown++; continue; }
      guests += Number(size);
      if (ticket.created_at >= now - 86400) recent += Number(size);
    }
    if (event.start.date.startsWith(month)) {
      monthlyGuests.count += guests;
      monthlyGuests.unknownPackages += unknown;
    }
    const soldOut = isEventSoldOut(event, now);
    if (event.start.date.startsWith(serviceDay.slice(0, 7)) && event.start.date < serviceDay) {
      const night = completed.get(event.start.date) ?? { soldOut: true, guests: 0, unknown: 0 };
      night.soldOut &&= isEventSoldOut(event); // Historical statistics retain explicit TT labels.
      night.guests += guests;
      night.unknown += unknown;
      completed.set(event.start.date, night);
    }
    if (event.start.date >= start && event.start.date < end) nights.push({soldOut,quota: soldOut ? undefined : ticketQuota(event, now, tickets) ?? undefined,packageMix:serviceTicketSummary(validBookedPackages(event.id,tickets).map(t=>t.description??"")),id:event.id,name:event.name,start:event.start.unix,guests,recent,drinks,unknown});
  }
  let foodPreorders: number | null = 0;
  try {
    for (const event of events.filter(event => event.start.date === serviceDay)) {
      const bookings = await readServicePlan(key, event.id);
      for (const booking of bookings) {
        for (const item of booking.extras) {
          if (item.kind === "food" && item.label === "Hummus-Platte") foodPreorders += item.quantity;
        }
      }
    }
  } catch {
    foodPreorders = null;
  }
  const monthlyNights: NightCounts = { soldOut: 0, busy: 0, half: 0, quiet: 0, unclear: 0 };
  for (const night of completed.values()) {
    if (night.soldOut) monthlyNights.soldOut++;
    else if (night.guests >= 45) monthlyNights.busy++;
    else if (night.unknown) monthlyNights.unclear++;
    else if (night.guests >= 25) monthlyNights.half++;
    else monthlyNights.quiet++;
  }
  return {asOf:now,ticketActivity:await activity,...bookings,nights,monthlyGuests,monthlyNights,foodPreorders,monthlyCategories,monthlyTables:{vip:monthlyCategories.VIP,worldstar:monthlyCategories["Worldstar VIP"]}};
}

let cached: { day:string; until:number; data:Promise<TicketFeed> } | undefined;
export function readTicketFeed(key:string) {
  const now = Date.now();
  const day = serviceDate(now);
  if (cached?.day === day && cached.until > now) return cached.data;
  const data = collect(key, Math.floor(now / 1000), day);
  cached = { day, until:now+60000,data };
  data.catch(()=>{ if(cached?.data === data) cached = undefined; });
  return data;
}

type ServiceOrder = {
  created_at: number | string;
  id: string;
  status: string;
  buyer_details?: { name?: string; first_name?: string; last_name?: string; email?: string };
  line_items: { item_id?: string; event_id?: string; type: string; description: string; quantity: number; event_summary?: { event_id: string; name?: string; start_date?: string } | null }[];
};
export type Booking = {
  id: string; name: string; tickets: string[]; extras: Supply[]; checkedIn: boolean; displayGroupId?: string;
};

export async function readServicePlan(key: string, eventId: string): Promise<Booking[]> {
  const auth = "Basic " + Buffer.from(key + ":").toString("base64");
  const [orders, tickets] = await Promise.all([
    readOrders<ServiceOrder>({event_id:eventId}, auth),
    pages<Ticket & { order_id?: string; full_name?: string; checked_in?: boolean|string }>("issued_tickets", {event_id:eventId,status:"valid"}, auth),
  ]);
  // v2 includes product lines and multi-event checkouts. Only fetch missing orders.
  const listedIds = new Set(orders.map(order => order.id));
  const orderIds = [...new Set(tickets.filter(t => t.event_id === eventId && t.status === "valid" && !t.add_on_id)
    .map(t => t.order_id).filter((id): id is string => Boolean(id)))].filter(id => !listedIds.has(id));
  const byOrder = new Map(orders.map(order => [order.id,order]));
  for (let offset=0; offset<orderIds.length; offset+=4) {
    const details = await Promise.all(orderIds.slice(offset,offset+4).map(id => readOrder<ServiceOrder>(id, auth)));
    for(const order of details)byOrder.set(order.id,order);
  }
  const bookings = new Map<string,Booking>();
  for (const ticket of tickets) {
    if (ticket.event_id !== eventId || ticket.status !== "valid" || ticket.add_on_id) continue;
    const id = ticket.order_id || ticket.id;
    const order = byOrder.get(id);
    if (order && !["completed","paid"].includes(order.status)) continue;
    const existing = bookings.get(id);
    const description = ticket.description?.trim() || "Ticketkategorie offen";
    const checkedIn = ticket.checked_in === true || ticket.checked_in === "true";
    if (existing) { existing.tickets.push(description); existing.checkedIn ||= checkedIn; continue; }
    const buyer = order?.buyer_details;
    const name = buyer?.name?.trim() || [buyer?.first_name,buyer?.last_name].filter(Boolean).join(" ") || ticket.full_name?.trim() || "Buchungsname fehlt";
    const booking: Booking = {id,name,tickets:[description],extras:[],checkedIn};
    bookings.set(id,booking);
    if (!order) continue;
    if (!Array.isArray(order.line_items)) throw new Error("Incomplete v2 order");
    const ids = new Set(order.line_items.map(line => line.event_summary?.event_id || line.event_id).filter(Boolean));
    booking.extras = order.line_items.filter(line => ["product","add_on"].includes(line.type) && line.quantity > 0)
      .filter(line => {
        const assigned = line.event_summary?.event_id || line.event_id;
        if (assigned) return assigned === eventId;
        if (ids.size !== 1 || !ids.has(eventId)) throw new Error("Ambiguous product event");
        return true;
      }).map(line => paidSupply(line.description,line.quantity));
  }
  // Group for display only. Keep each source order and its check-in state intact.
  const buyers = new Map<string,string>();
  for (const booking of bookings.values()) {
    const email = byOrder.get(booking.id)?.buyer_details?.email?.trim().toLowerCase();
    if (!email || booking.name === "Buchungsname fehlt") continue;
    const name = booking.name.normalize("NFC").trim().replace(/\s+/gu," ").toLocaleLowerCase("de");
    const identity = JSON.stringify([email,name]);
    const firstId = buyers.get(identity) ?? booking.id;
    buyers.set(identity,firstId);
    booking.displayGroupId = firstId;
  }
  return [...bookings.values()].sort((a,b)=>a.name.localeCompare(b.name,"de"));
}

async function recentBookings(auth: string, now: number, events: Map<string, EventRow>) {
  const start = serviceStart(now * 1000) / 1000;
  const cutoff = Math.min(start, now - 600);
  let from = cutoff;
  let until = now;
  let span = 86400;
  const bookings: (ServiceOrder & { at: number })[] = [];
  while (true) {
    const orders = await readOrders<ServiceOrder>({
      created_at_gte: String(from), created_at_lte: String(until),
    }, auth);
    const batch = orders.filter(order => purchasedTickets(order) > 0)
      .map(order => ({ ...order, at: purchaseTime(order) })).filter(order => order.at >= from && order.at <= until);
    bookings.push(...batch);
    if (bookings.length >= 4 || from === 0) break;
    until = from - 1;
    from = Math.max(0, from - span);
    span *= 2;
  }
  bookings.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  const count = bookings.filter(order => order.at >= start).length;
  const relevant = bookings.filter((order, index) => index < 4 || order.at >= now - 600);
  const records = await Promise.all(relevant.map(async order => {
    const items = order.line_items.filter(line => line.type === "ticket" && line.quantity > 0);
    const needsLookup = items.some(line => !line.event_summary?.event_id && !line.event_id
      && !(line.event_summary?.name && line.event_summary?.start_date));
    const tickets = needsLookup ? await pages<Ticket & {ticket_type_id?: string; order_id?: string}>(
      "issued_tickets", {order_id: order.id}, auth,
    ).catch(() => []) : [];
    const lines = items.map(line => {
      const summary = line.event_summary;
      const matching = tickets.filter(t => t.order_id === order.id && !t.add_on_id
        && (line.item_id && t.ticket_type_id ? line.item_id === t.ticket_type_id : line.description === t.description));
      const ids = new Set(matching.map(ticket => ticket.event_id).filter(Boolean));
      const eventId = summary?.event_id || line.event_id || (ids.size === 1 ? [...ids][0] : undefined);
      const event = eventId ? events.get(eventId) : undefined;
      return {
        ticket: (line.quantity > 1 ? line.quantity + " × " : "") + (line.description || "Ticket"),
        eventId, event: summary?.name || event?.name, date: summary?.start_date?.slice(0, 10) || event?.start?.date,
      };
    });
    return { id: order.id, at: order.at, lines };
  }));
  const bookingAlerts: BookingAlert[] = records.filter(order => order.at >= now - 600).reverse().map(order => ({
    id: order.id, at: order.at, label: order.lines.map(line => line.ticket).join(" · "),
    eventId: order.lines[0].eventId, eventDate: order.lines[0].date, eventName: order.lines[0].event,
  }));
  return {bookingAlerts, bookingDay: {count, latest: records[0], recent: records.slice(0, 4)}};
}

// Load on opening Venue Performance; independent of live dashboard refreshes.
let leadCache: { key: string; day: string; until: number; data: Promise<import('./booking-lead').LeadFeed> } | undefined;
export function readBookingLead(key: string) {
  const today = serviceDate(Date.now());
  if (leadCache?.key === key && leadCache.day === today && leadCache.until > Date.now()) return leadCache.data;
  const data = collectBookingLead(key, today);
  leadCache = { key, day: today, until: Date.now() + 15*60000, data };
  data.catch(() => { if (leadCache?.data === data) leadCache = undefined; });
  return data;
}
async function collectBookingLead(key: string, today: string) {
  const { emptyLead, addLeadEvent } = await import('./booking-lead');
  const { partitionPerformanceEvents } = await import('./battle-math');
  const auth = 'Basic ' + Buffer.from(key + ':').toString('base64');
  const feed = { month: today.slice(0,7), groups: { all: emptyLead(), jam: emptyLead(), nyjb: emptyLead(), weekend: emptyLead(), friday: emptyLead(), saturday: emptyLead() } };
  const { active } = partitionPerformanceEvents(await pages<EventRow>('events', {}, auth));
  const events = active.filter(e => e.start?.date?.startsWith(feed.month) && e.start.date < today);
  for (let i=0; i<events.length; i+=3) {
    await Promise.all(events.slice(i,i+3).map(async event => {
      const [tickets, orders] = await Promise.all([
        pages<import('./booking-lead').LeadTicket>('issued_tickets', { event_id: event.id, status: 'valid' }, auth),
        readOrders<import('./booking-lead').LeadOrder>({ event_id: event.id }, auth),
      ]);
      addLeadEvent(feed, event, tickets, orders, today);
    }));
  }
  return feed;
}

export type MonthSummary = Pick<TicketFeed, 'monthlyGuests' | 'monthlyCategories' | 'monthlyTables'> & { counts: NightCounts };
export async function readNightHistory(key: string, month: string) {
  return (await readMonthSummary(key, month)).counts;
}
// Only load a historical month when requested; failed/partial reads never become zero counts.
const nightHistoryCache = new Map<string, { key: string; until: number; data: Promise<MonthSummary> }>();
export async function readMonthSummary(key: string, month: string) {
  const now = Date.now();
  const today = serviceDate(now);
  const cached = nightHistoryCache.get(month);
  if (cached?.key === key && cached.until > now) return cached.data;
  const data = collectNightHistory(key, month, today);
  nightHistoryCache.set(month, { key, until: now + 300_000, data });
  if (nightHistoryCache.size > 13) nightHistoryCache.delete(nightHistoryCache.keys().next().value!);
  data.catch(() => { if (nightHistoryCache.get(month)?.data === data) nightHistoryCache.delete(month); });
  return data;
}
async function collectNightHistory(key: string, month: string, today: string): Promise<MonthSummary> {
  const { isCancelledEvent } = await import('./battle-math');
  const auth = 'Basic ' + Buffer.from(key + ':').toString('base64');
  const active = (await pages<EventRow>('events', {}, auth)).filter(e => !isCancelledEvent(e) && ['published', 'close_sales', 'sales_closed'].includes(e.status));
  const events = active.filter(e => e.start?.date?.startsWith(month));
  const monthlyGuests = { count: 0, unknownPackages: 0 };
  const monthlyCategories: TicketFeed['monthlyCategories'] = { Club: 0, 'Club Plus': 0, Premium: 0, VIP: 0, 'Worldstar VIP': 0, 'Weitere Tickets': 0 };
  const completed = new Map<string, { soldOut: boolean; guests: number; unknown: number }>();
  for (let i = 0; i < events.length; i += 3) {
    await Promise.all(events.slice(i, i + 3).map(async event => {
      const tickets = await pages<Ticket>('issued_tickets', { event_id: event.id, status: 'valid' }, auth);
      const night = completed.get(event.start.date) ?? { soldOut: true, guests: 0, unknown: 0 };
      night.soldOut &&= isEventSoldOut(event);
      for (const ticket of tickets) {
        if (ticket.event_id !== event.id || ticket.status !== 'valid' || ticket.add_on_id) continue;
        monthlyCategories[ticketCategory(ticket.description ?? '')]++;
        const size = packageSize(ticket.description ?? '');
        if (size) { night.guests += Number(size); monthlyGuests.count += Number(size); }
        else { night.unknown++; monthlyGuests.unknownPackages++; }
      }
      if (event.start.date < today) completed.set(event.start.date, night);
    }));
  }
  const counts: NightCounts = { soldOut: 0, busy: 0, half: 0, quiet: 0, unclear: 0 };
  for (const night of completed.values()) {
    if (night.soldOut) counts.soldOut++;
    else if (night.guests >= 45) counts.busy++;
    else if (night.unknown) counts.unclear++;
    else if (night.guests >= 25) counts.half++;
    else counts.quiet++;
  }
  return { counts, monthlyGuests, monthlyCategories, monthlyTables: { vip: monthlyCategories.VIP, worldstar: monthlyCategories["Worldstar VIP"] } };
}
