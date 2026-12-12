import 'server-only';
import { snackCents, type Sale } from '../food';
import { readSalesWindow, request } from '../sumup-sales';
import { serviceDate, serviceStart } from '../service-day';
import { historyMonth } from './history-window';
import { privateMemo } from './private-cache';
import type { SalesMix } from './hall';

export function measureSale(sale: Sale) {
  if (sale.currency?.code !== 'EUR' || !sale.items?.length) throw Error('Invalid receipt');
  const result = { snacks: 0, portions: 0, cocktails: 0, drinks: 0, other: 0 };
  for (const item of sale.items) {
    if (item.quantity === 0 || ['DEPOSIT','FEE','GIFT_CARD'].includes(item.type ?? '')) continue;
    const value = snackCents([item], sale.currency.scale);
    if (value === null || !Number.isSafeInteger(item.quantity) || item.quantity < 0) throw Error('Incomplete receipt');
    const categories = item.categories?.map(c => c.name.trim().toLowerCase()) ?? [];
    const cocktail = categories.some(c => /^(cocktails|mocktails)$/.test(c));
    if (item.type === 'CUSTOM') result.other += value;
    else if (categories.includes('bar snacks')) { result.snacks += value; result.portions += item.quantity; }
    else if (cocktail || categories.some(c => /^(drinks|getränke|soft drinks|softdrinks|bier|beer|biere|wein|weine|wine|spirituosen|spirits|schaumwein|kaffee|coffee|longdrinks|wasser|aperitif|champagner)$/.test(c))) {
      result.drinks += value;
      if (cocktail) result.cocktails += item.quantity;
    } else result.other += value;
  }
  return result;
}

export async function readHallSales(month: string) {
  const merchant = process.env.SUMUP_MERCHANT_CODE?.trim(), token = process.env.SUMUP_API_KEY?.trim();
  if (!merchant || !token) throw Error('SumUp unavailable');
  const start = (m: string) => serviceStart(Date.parse(m + '-01T12:00Z'));
  const from = start(month), end = Math.min(serviceStart(Date.now()), start(historyMonth(month,1)));
  if (end <= from) return {};
  return privateMemo('hall-sales:' + month + ':' + end, merchant + token, 1800000, async () => {
    const deadline = Date.now() + 235000;
    const sales = await readSalesWindow(merchant, token, from, end - 1, deadline, async (id, closed) => {
      const row = await request('https://api.sumup.com/v1.0/merchants/' + encodeURIComponent(merchant) +
        '/sales/' + encodeURIComponent(id), token, undefined, deadline) as Sale;
      if (row.id !== id) throw Error('Receipt mismatch');
      return { date: serviceDate(closed), mix: measureSale(row) };
    });
    const dates: SalesMix = {};
    for (const {date, mix} of sales) {
      const entry = dates[date] ??= { snacks: 0, portions: 0, cocktails: 0, drinks: 0, other: 0 };
      for (const k of Object.keys(mix) as (keyof typeof mix)[]) entry[k] += mix[k];
    }
    return dates;
  });
}
