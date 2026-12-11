import { serviceDate } from "./service-day";
import { weekDay } from "./ticket-weeks";

export type SnackSale = {
  date: string;
  closed: number;
  portions: number;
  cents: number | null;
  uncategorized: boolean;
};

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

// Put 00:00–02:59 after 23:59 and compare local clock times across DST changes.
function serviceClock(timestamp: number) {
  const time = clock.format(timestamp);
  return (time < "03:00:00" ? "1" : "0") + time;
}

function totals(sales: SnackSale[], guests: Map<string, number | null>, from: string, to: string) {
  const dates = new Set<string>();
  let cents: number | null = 0;
  let portions = 0;
  let uncategorized = false;
  for (const sale of sales) {
    if (sale.date < from || sale.date > to) continue;
    dates.add(sale.date);
    portions += sale.portions;
    uncategorized ||= sale.uncategorized;
    if (sale.cents === null) cents = null;
    else if (cents !== null) cents += sale.cents;
  }
  // Include evenings with payments but zero snacks. Never divide by a partial guest count.
  const counts = [...dates].map(date => guests.get(date) ?? 0);
  const booked = counts.every(n => n > 0) ? counts.reduce((sum, n) => sum + n, 0) : 0;
  const perGuestCents = booked && cents !== null ? Math.round(cents / booked) : null;
  return { from, to, portions, cents, perGuestCents, evenings: dates.size, uncategorized };
}

export function compareSnackWeeks(sales: SnackSale[], guests: Map<string, number | null>, now: number) {
  const today = serviceDate(now);
  const monday = weekDay(now / 1000, 0);
  const previousMonday = weekDay(now / 1000, -7);
  const previousSunday = weekDay(now / 1000, -1);
  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  const live = sales.some(sale => sale.date === today);
  const offset = live ? weekday : Math.max(0, weekday - 1);
  const current = totals(sales, guests, monday, weekDay(now / 1000, offset));
  const full = totals(sales, guests, previousMonday, previousSunday);
  if (!current.evenings) return { current, previous: null, full, until: null };

  // Before the first payment, compare only completed service days. During service,
  // truncate last week's matching evening to the same Berlin time.
  const cutoff = serviceClock(now);
  const previousToday = weekDay(now / 1000, weekday - 7);
  const matched = live ? sales.filter(sale => sale.date !== previousToday || serviceClock(sale.closed) <= cutoff) : sales;
  const previous = totals(matched, guests, previousMonday, weekDay(now / 1000, offset - 7));
  return { current, previous, full, until: live ? clock.format(now).slice(0, 5) : null };
}

export type SnackWeeks = ReturnType<typeof compareSnackWeeks>;
