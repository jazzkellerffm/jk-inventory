import 'server-only';
import { readOrders } from '../ticket-orders';
import { serviceStart } from '../service-day';
import { berlinDay } from './finance';
import { privateMemo } from './private-cache';
import { summarizeSumUp, summarizeTickets, type FinanceOrder, type SumUpFinanceRow, type SumUpFinanceDetail, type Valuation } from './finance';
import { needsRefundDetail, sumupId } from './sumup-refunds';

function valuation(): Valuation {
  // Agreed sale-value allocation, not cost or additional revenue.
  // Moët is Philipp's provisional EUR 129 estimate and can be overridden.
  const config: Valuation = { drinkCents: 1500,
    bottles: { 'Glas Crémant': 800, 'Flasche Crémant': 5000, 'Flasche Moët': 12900 }, clubPerGuest: {} };
  const raw = process.env.STAFF_ADMIN_VALUATION_JSON;
  if (!raw) return config;
  const data = JSON.parse(raw);
  for (const field of ['bottles', 'clubPerGuest'] as const) {
    if (data[field] && typeof data[field] === 'object' && !Array.isArray(data[field])) {
      for (const [key, value] of Object.entries(data[field])) {
        if (!Number.isSafeInteger(value) || (value as number) < 0) throw Error('Invalid valuation');
        config[field][key] = value as number;
      }
    }
  }
  return config;
}

export async function readSumUpRange(from: number, end: number) {
  const merchant = process.env.SUMUP_MERCHANT_CODE?.trim(), token = process.env.SUMUP_API_KEY?.trim();
  if (!merchant || !token) throw Error('SumUp not configured');
  const path = `https://api.sumup.com/v2.1/merchants/${encodeURIComponent(merchant)}/transactions/history`;
  let query = new URLSearchParams({ oldest_time: new Date(from).toISOString(), newest_time: new Date(end).toISOString(),
    limit: '100', order: 'ascending' }).toString();
  const seen = new Set<string>(), rows: SumUpFinanceRow[] = [];
  while (query) {
    if (seen.has(query) || seen.size >= 150) throw Error('Incomplete SumUp history');
    seen.add(query);
    const response = await fetch(path + '?' + query, { headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error('SumUp unavailable');
    const body = await response.json();
    if (!Array.isArray(body.items)) throw Error('Invalid SumUp history');
    for (const row of body.items) {
      if (!Number.isFinite(Date.parse(row.timestamp))) throw Error('Invalid transaction time');
      if (Date.parse(row.timestamp) >= from && Date.parse(row.timestamp) < end) rows.push(row);
    }
    const nextLink = body.links?.find((link: {rel: string}) => link.rel === 'next');
    if (!nextLink) break;
    if (typeof nextLink.href !== 'string' || !nextLink.href) throw Error('Incomplete SumUp page');
    const href = nextLink.href;
    query = href.startsWith('?') ? href.slice(1) : href.startsWith('/') || /^https?:/.test(href)
      ? new URL(href, path).searchParams.toString() : new URLSearchParams(href).toString();
    if (!query) throw Error('Invalid SumUp cursor');
  }
  const ids = [...new Set(rows.filter(needsRefundDetail).map(sumupId))];
  const details: SumUpFinanceDetail[] = [];
  for (let i = 0; i < ids.length; i += 4) {
    const batch = await Promise.all(ids.slice(i, i + 4).map(async id => {
      if (!id) return null;
      const response = await fetch(`https://api.sumup.com/v2.1/merchants/${encodeURIComponent(merchant)}/transactions?id=${encodeURIComponent(id)}`,
        { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error('SumUp refund details unavailable');
      const detail = await response.json();
      if (detail.id !== id) throw Error('SumUp refund reference mismatch');
      return detail as SumUpFinanceDetail;
    }));
    for (const detail of batch) if (detail) details.push(detail);
  }
  return { rows, details };
}

export function sumup(month: string) {
  const identity = (process.env.SUMUP_MERCHANT_CODE ?? '') + (process.env.SUMUP_API_KEY ?? '');
  return privateMemo('sumup:' + month, identity, month === berlinDay(Date.now()).slice(0, 7) ? 60000 : 600000, async () => {
    // Cover calendar month and its last service night, including month-end 00–03h.
    const from = Date.parse(month + '-01T00:00:00+02:00');
    const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1, 12));
    const end = Math.min(Date.now(), serviceStart(next.getTime()));
    const { rows, details } = await readSumUpRange(from, end);
    return summarizeSumUp(rows, month, details);
  });
}

export function tickets(month: string) {
  const key = process.env.TICKET_TAILOR_API_KEY?.trim();
  if (!key) return Promise.reject(Error('Ticket Tailor not configured'));
  // Share the private server read between the current evening and selected month.
  return privateMemo('orders', key, 60000, () =>
    readOrders<FinanceOrder>({}, 'Basic ' + Buffer.from(key + ':').toString('base64'))
  ).then(orders => summarizeTickets(orders, month, valuation()));
}

export async function readAdminSummary(month: string) {
  const [tt, su] = await Promise.allSettled([tickets(month), sumup(month)]);
  const ticket = tt.status === 'fulfilled' ? tt.value : null;
  const bar = su.status === 'fulfilled' ? su.value : null;
  return { month, asOf: Date.now(), ticket, bar,
    combinedPayments: ticket?.netPayments != null && bar?.netPayments != null ? ticket.netPayments + bar.netPayments : null };
}
export type AdminSummary = Awaited<ReturnType<typeof readAdminSummary>>;
