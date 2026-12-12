import type { AdminSummary } from './data';
import { serviceDate } from '../service-day';
import { ticketTotal, type NightFinance } from './finance';

export type Costs = Partial<Record<'band' | 'team' | 'other', string>>;
export type Metric = 'gross' | 'net' | 'margin';
export type SalesMix = Record<string, { snacks: number; portions: number; drinks: number; cocktails: number; other: number; cocktailsComplete?: boolean; includedCocktails?: number|null }>;

export function combinedCocktails(mix:SalesMix[string]|undefined):number|null {
  if(!mix||mix.cocktailsComplete!==true||typeof mix.includedCocktails!=='number'||
    !Number.isSafeInteger(mix.includedCocktails)||mix.includedCocktails<0||!Number.isSafeInteger(mix.cocktails)||mix.cocktails<0)return null;
  return mix.cocktails+mix.includedCocktails;
}

export function cocktailLeader<T extends {date:string}>(nights:T[],sales:SalesMix|undefined):T|undefined {
  if(!sales||nights.some(n=>combinedCocktails(sales[n.date])===null))return undefined;
  return [...nights].filter(n=>combinedCocktails(sales[n.date])!>0).sort((a,b)=>combinedCocktails(sales[b.date])!-combinedCocktails(sales[a.date])!||a.date.localeCompare(b.date))[0];
}

export function euroInput(raw?: string) {
  if (!raw || !/^\d{1,7}([.,]\d{1,2})?$/.test(raw.trim())) return null;
  return Math.round(Number(raw.replace(',', '.')) * 100);
}

function formatOf(date: string, name: string) {
  if (/world[ -]?star/i.test(name)) return 'Worldstar';
  if (/jam[ -]?session/i.test(name)) return 'Jam Session';
  if (/new york jazz bar|\bnyjb\b/i.test(name)) return 'NYJB';
  if ([5,6].includes(new Date(date).getUTCDay())) return 'Weekend';
  return 'Specials';
}

export function buildHall(data: AdminSummary, costs: Record<string, Costs> = {}) {
  const cutoff = serviceDate(data.asOf);
  const dates = new Map<string, NightFinance[]>();
  for (const n of data.ticket?.nights ?? []) {
    if (n.date >= cutoff || !n.date.startsWith(data.month + '-')) continue;
    const list = dates.get(n.date) ?? [];
    list.push(n);
    dates.set(n.date, list);
  }
  const missing = new Set(Object.keys(data.bar?.nights ?? {}).filter(d => d < cutoff && !dates.has(d)));
  const nights = [...dates].flatMap(([date, events]) => {
    const bar = data.bar?.nights[date];
    if (bar == null || !Number.isSafeInteger(bar) || events.some(e => ticketTotal(e) === null)) {
      missing.add(date);
      return [];
    }
    const sum = (field: 'ticketCents'|'feeCents'|'addonCents'|'guests') => events.reduce((s,n) => s + n[field], 0);
    const tickets = sum('ticketCents'), fees = sum('feeCents'), addons = sum('addonCents');
    const guests = events.some(n => n.unknownGuests) ? null : sum('guests') || null;
    const ticketGross = tickets + fees + addons;
    const gross = ticketGross + bar;
    const { band, team, other } = costs[date] ?? {};
    // JKOS allocation: per source and service night, rounded to whole cents.
    const netBar = Math.round(bar * 100 / 119);
    const netTickets = Math.round(ticketGross * 100 / 107);
    const net = netBar + netTickets;
    const amounts = [band, team, other].map(euroInput);
    const margin = amounts.every(x => x !== null) ? net - amounts.reduce((s,x) => s + x,0) : null;
    const name = events.map(e => e.name).join(' · ');
    const formats = new Set(events.map(e => formatOf(date, e.name)));
    return [{ date, name, format: formats.size > 1 ? 'Mehrere Formate' : formatOf(date,name),
      tickets, fees, addons, ticketGross, guests, gross, net, netBar, netTickets, margin, bar, hours: data.bar?.hours?.[date] ?? {},
      perGuest: guests ? Math.round(gross / guests) : null, spend: guests ? Math.round(bar / guests) : null }];
  }).sort((a,b) => a.date.localeCompare(b.date));
  return { nights, missing: [...missing].sort(), issues: !!(data.ticket?.eventIssues || data.bar?.paymentIssues),
    unavailable: !data.ticket || !data.bar };
}
export type Night = ReturnType<typeof buildHall>['nights'][number];

export function rank(nights: Night[], metric: Metric | 'bar' | 'spend' | 'guests' | 'ticketGross') {
  return nights.filter(n => n[metric] !== null).sort((a,b) => b[metric]! - a[metric]! || a.date.localeCompare(b.date));
}

export function series(nights: Night[], month: string, asOf: number) {
  const end = new Date(Date.UTC(+month.slice(0,4), +month.slice(5), 0)).getUTCDate();
  const cutoff = serviceDate(asOf);
  let total = 0;
  const values: number[] = [];
  for (let d = 1; d <= end; d++) {
    const date = month + '-' + String(d).padStart(2,'0');
    if (date >= cutoff) break;
    total += nights.find(n => n.date === date)?.gross ?? 0;
    values.push(total);
  }
  return values;
}
