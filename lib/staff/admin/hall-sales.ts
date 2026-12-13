import 'server-only';
import { snackCents, type Sale } from '../food';
import { readSalesWindow, request, normalizeSale, type ItemSale } from '../sumup-sales';
import { readSumupCocktailNights } from '../sumup';
import { isCocktailCategory, sumupCocktail } from '../cocktail-products';
import { serviceDate, serviceStart } from '../service-day';
import { historyMonth } from './history-window';
import { readIncludedCocktailNights } from '../included-bestsellers';
import { privateMemo } from './private-cache';
import type { SalesMix } from './hall';

export function measureSale(sale: Sale) {
  if (sale.currency?.code !== 'EUR' || !sale.items?.length) throw Error('Invalid receipt');
  const result = { snacks: 0, portions: 0, cocktails: 0, drinks: 0, other: 0, cocktailsComplete: true };
  for (const item of sale.items) {
    if (item.quantity === 0 || ['DEPOSIT','FEE','GIFT_CARD'].includes(item.type ?? '')) continue;
    const value = snackCents([item], sale.currency.scale);
    if (value === null || !Number.isSafeInteger(item.quantity) || item.quantity < 0) throw Error('Incomplete receipt');
    const categories = item.categories?.map(c => c.name.trim().toLowerCase()) ?? [];
    const generic = /^(drinks?|getränke|custom amount|custom item|benutzerdefinierter betrag|freier betrag)$/i.test(item.name?.trim()??'');
    const product = item.type !== 'CUSTOM' && !generic && (item.type === 'CATALOG' || categories.length>0);
    const cocktail = product && isCocktailCategory(categories);
    if(product && (!categories.length || !item.name?.trim())) result.cocktailsComplete=false;
    if(cocktail) result.cocktails += item.quantity*sumupCocktail(item.name).multiplier;
    if (item.type === 'CUSTOM') result.other += value;
    else if (categories.includes('bar snacks')) { result.snacks += value; result.portions += item.quantity; }
    else if (cocktail || categories.some(c => /^(drinks|getränke|soft drinks|softdrinks|bier|beer|biere|wein|weine|wine|spirituosen|spirits|schaumwein|kaffee|coffee|longdrinks|wasser|aperitif|champagner)$/.test(c))) {
      result.drinks += value;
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
  const included = privateMemo('hall-included-v2:' + month + ':' + end, process.env.INCLUDED_DRINKS_SUPABASE_URL + ':' + process.env.INCLUDED_DRINKS_PUBLISHABLE_KEY, 300000, () => readIncludedCocktailNights(from,end)).catch(()=>null);
  const paid = privateMemo('hall-sales-v3:' + month + ':' + end, merchant + token, 1800000, async () => {
    const deadline = Date.now() + 260000;
    const normalized:ItemSale[]=[];
    const sales = await readSalesWindow(merchant, token, from, end - 1, deadline, async (id, closed) => {
      const row = await request('https://api.sumup.com/v1.0/merchants/' + encodeURIComponent(merchant) +
        '/sales/' + encodeURIComponent(id), token, undefined, deadline) as Sale;
      if (row.id !== id) throw Error('Receipt mismatch');
      try{normalized.push(normalizeSale(row,id));}catch{/* shared transaction reader can recover matching receipts */}
      return { date: serviceDate(closed), mix: measureSale(row) };
    });
    const dates: SalesMix = {};
    for (const {date, mix} of sales) {
      const entry = dates[date] ??= { snacks: 0, portions: 0, cocktails: 0, drinks: 0, other: 0, cocktailsComplete: true };
      for (const k of ['snacks','portions','cocktails','drinks','other'] as const) entry[k] += mix[k];
      entry.cocktailsComplete = entry.cocktailsComplete && mix.cocktailsComplete;
    }
    // Reuse already fetched sales; no second monthly receipt scan. Same transaction-backed
    // count, deduplication, category rules and service day as the live Cocktail Counter.
    const counts=await readSumupCocktailNights(merchant,token,from,end,deadline,normalized).catch(()=>null);
    for(const [date,mix] of Object.entries(dates)){
      const count=counts?.[date];
      mix.cocktailsComplete=typeof count==='number';
      if(typeof count==='number')mix.cocktails=count;
    }
    return dates;
  });
  const [dates,inc]=await Promise.all([paid,included]);
  return Object.fromEntries(Object.entries(dates).map(([date,mix])=>[date,{...mix,includedCocktails:inc===null?null:inc[date]??0}]));
}
