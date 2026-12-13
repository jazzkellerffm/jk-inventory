import "server-only";
import { bestsellerStart, type BestsellerPeriod } from "./bestseller-period";
import { serviceDate, serviceStart } from "./service-day";
import { prepWeight } from "./bar-workload";
import { readSales, type ItemSale } from "./sumup-sales";
import type { BarFeed, Payment, ReceiptItem, BestsellerFeed } from "./types";
import { addCocktail, isCocktailCategory, sortedCocktails, sumupCocktail, type CocktailCount } from "./cocktail-products";

const minute = 60_000;
const api = "https://api.sumup.com";
const receiptCache = new Map<string, { until: number; items: ReceiptItem[] }>();
let lastFeed: { key: string; start: number; until: number; value: Promise<BarFeed> } | undefined;

type Transaction = {
  id?: string;
  transaction_id?: string;
  transaction_code?: string;
  product_summary?: string;
  type?: string;
  status?: string;
  timestamp: string;
  amount: number;
  currency: string;
};

async function read(path: string, token: string, deadline = Infinity) {
  if (Date.now() >= deadline) throw new Error("SumUp request budget exhausted");
  const response = await fetch(api + path, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(Math.max(1, Math.min(5000, deadline - Date.now()))),
  });
  if (!response.ok) throw new Error(`SumUp HTTP ${response.status}`);
  return response.json();
}

function parseItems(products: unknown): ReceiptItem[] {
  if (!Array.isArray(products)) return [];
  return products.flatMap(product => {
    const name = typeof product?.name === "string" ? product.name.trim() : "";
    const quantity = Number(product?.quantity);
    const nonProduct = ["CUSTOM", "FEE", "DEPOSIT", "GIFT_CARD"].includes(product?.type) || generic.test(name);
    const categories:string[]=Array.isArray(product?.categories)?product.categories.flatMap((category:unknown)=>{
      if(typeof category==="string")return category.trim()?[category.trim()]:[];
      if(category&&typeof category==="object"&&"name" in category&&typeof category.name==="string"&&category.name.trim())return [category.name.trim()];
      return [];
    }):[];
    const catalogItem = !nonProduct && (product?.type === "CATALOG" || categories.length > 0);
    return name ? [{ name, quantity: quantity > 0 && Number.isFinite(quantity) ? quantity : null, catalogItem, nonProduct, ...(categories.length?{categories}:{}) }] : [];
  });
}

// Record only API status and product-field availability, never receipt/customer data.
async function readItemDetails(path: string, token: string, source: "receipt" | "transaction", deadline = Infinity) {
  try {
    const data = await read(path, token, deadline);
    const products = source === "receipt" ? data?.transaction_data?.products : data?.products;
    if (!Array.isArray(products) || !products.length) {
      console.warn("SumUp item diagnostics", { source, result: "no-products",
        hasTransactionData: !!data?.transaction_data, productsType: typeof products, isNull: products === null, isArray: Array.isArray(products),
        count: Array.isArray(products) ? products.length : null });
    } else if (parseItems(products).some(item => item.quantity === null)) {
      console.warn("SumUp item diagnostics", { source, result: "missing-quantity", count: products.length });
    }
    return data;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = /^SumUp HTTP (\d{3})$/.exec(message)?.[1];
    console.warn("SumUp item diagnostics", { source, result: "request-failed",
      status: status || null, kind: error instanceof Error ? error.name : "UnknownError" });
    return null;
  }
}

async function receiptItems(merchant: string, payment: Payment, token: string, deadline = Infinity): Promise<ReceiptItem[]> {
  const id = payment.id;
  const key = merchant + "/" + id;
  const cached = receiptCache.get(key);
  if (cached && cached.until > Date.now()) return cached.items;

  const mid = encodeURIComponent(merchant);
  const receipt = await readItemDetails(`/v1.1/receipts/${encodeURIComponent(id)}?mid=${mid}`, token, "receipt", deadline);
  let items = parseItems(receipt?.transaction_data?.products);
  if (!items.length) {
    const field = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? "id" : "transaction_code";
    const query = new URLSearchParams({ [field]: id });
    const transaction = await readItemDetails(`/v2.1/merchants/${mid}/transactions?${query}`, token, "transaction", deadline);
    items = parseItems(transaction?.products);
  }
  const recent = Date.now() - Date.parse(payment.at) < 5 * minute;
  const retryAfter = recent ? 12_000 : minute;
  if (receiptCache.size >= 2000) receiptCache.delete(receiptCache.keys().next().value!);
  receiptCache.set(key, { items, until: Date.now() + (items.length ? 24 * 60 * minute : retryAfter) });
  return items;
}

type ItemPayment = Payment & { transactionCode?: string; saleId?: string; itemsComplete?: boolean };

async function history(merchant: string, token: string, since: number, now: number, deadline = Infinity) {
  const path = `/v2.1/merchants/${encodeURIComponent(merchant)}/transactions/history`;
  const query = new URLSearchParams({
    oldest_time: new Date(since).toISOString(), newest_time: new Date(now).toISOString(),
    order: "descending", limit: "100", "statuses[]": "SUCCESSFUL", "types[]": "PAYMENT",
  });
  let cursor = query.toString();
  const seen = new Set<string>();
  const payments = new Map<string, ItemPayment>();
  while (cursor) {
    if (seen.has(cursor) || seen.size >= 30) throw new Error("Incomplete SumUp history");
    seen.add(cursor);
    const page = await read(path + "?" + cursor, token, deadline);
    if (!Array.isArray(page?.items)) throw new Error("Invalid SumUp history");
    for (const row of page.items as Transaction[]) {
      const id = row.transaction_id || row.id || row.transaction_code;
      const time = Date.parse(row.timestamp);
      if (!id || row.type !== "PAYMENT" || row.status !== "SUCCESSFUL" ||
          !Number.isFinite(time) || time < since || time >= now ||
          !Number.isFinite(row.amount) || !/^[A-Z]{3}$/.test(row.currency)) continue;
      payments.set(id, { id, transactionCode: row.transaction_code, at: row.timestamp, amount: row.amount, currency: row.currency,
        summary: typeof row.product_summary === "string" ? row.product_summary.trim() : undefined, items: [] });
    }
    const next = page.links?.find((link: { rel: string }) => link.rel === "next");
    if (!next) { cursor = ""; continue; }
    if (typeof next.href !== "string" || !next.href.trim()) throw new Error("Invalid SumUp pagination");
    // SumUp normally returns a bare query string, not a relative URL.
    const href = next.href.trim();
    cursor = href.startsWith("?") ? href.slice(1)
      : href.startsWith("/") || /^https?:\/\//.test(href)
        ? new URL(href, api).searchParams.toString()
        : new URLSearchParams(href).toString();
    if (!cursor || !new URLSearchParams(cursor).has("newest_ref") && !new URLSearchParams(cursor).has("oldest_ref")) {
      throw new Error("Invalid SumUp pagination");
    }
  }
  return [...payments.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

async function collect(merchant: string, token: string, now: number, start: number): Promise<BarFeed> {
  const since = now - 60 * minute;
  const historyRows = await history(merchant,token,Math.min(since,start),now);
  const sorted = historyRows.filter(payment => Date.parse(payment.at) >= since);
  const eveningCents = historyRows.reduce((sum,payment) =>
    payment.currency === "EUR" && Date.parse(payment.at) >= start
      ? sum + Math.round(payment.amount * 100) : sum, 0);
  const buckets = Array<number>(12).fill(0);
  for (const payment of sorted) buckets[Math.floor((Date.parse(payment.at) - since) / (5 * minute))]++;
  const latest = sorted.slice(0, 8);
  const recent = sorted.filter(payment => Date.parse(payment.at) >= now - 5 * minute);
  const needsItems = sorted.slice(0, Math.max(latest.length, recent.length));
  await attachSaleItems(merchant, token, needsItems, now, 10_000);
  let paidEffort = 0;
  let missingReceiptDetails = false;
  const countedSales = new Set<string>();
  for (const payment of recent) {
    if (!payment.itemsComplete) missingReceiptDetails = true;
    if (payment.saleId && countedSales.has(payment.saleId)) continue;
    if (payment.saleId) countedSales.add(payment.saleId);
    for (const item of payment.items) {
      if (!item.nonProduct && item.quantity === null) missingReceiptDetails = true;
      if (countable(item)) paidEffort += prepWeight(item.name, item.categories) * (item.quantity ?? 0);
    }
  }
  return {
    paidEffort, missingReceiptDetails,
    asOf: new Date(now).toISOString(), buckets, payments: latest, eveningCents,
    recentCount: buckets.slice(-3).reduce((a, b) => a + b, 0),
  };
}

export function readBarFeed(merchant: string, token: string) {
  const now = Date.now();
  const start = serviceStart(now);
  if (lastFeed?.key === merchant && lastFeed.start === start && now < lastFeed.until) return lastFeed.value;
  const value = collect(merchant, token, now, start);
  lastFeed = { key: merchant, start, until: now + 12_000, value };
  value.catch(() => { if (lastFeed?.value === value) lastFeed = undefined; });
  return value;
}

// A transaction summary is display text, not a list with reliable quantities.
// Match actual sale lines by the provider's payment reference; never by amount/name/time.
async function attachSaleItems(merchant: string, token: string, payments: ItemPayment[], now: number, budgetMs = 240_000, preloadedSales?:ItemSale[]) {
  const deadline = Date.now() + budgetMs;
  if (!payments.length) return;
  let sales: ItemSale[] = preloadedSales ?? [];
  try {
    const since = Math.min(...payments.map(payment => Date.parse(payment.at)));
    if(!preloadedSales)sales = await readSales(merchant, token, since, now, deadline);
  } catch (error) {
    console.warn("SumUp sale items unavailable", error instanceof Error && /^SumUp HTTP \d{3}$/.test(error.message)
      ? error.message : "request failed");
  }
  const byReference = new Map<string, ItemSale | null>();
  for (const sale of sales) for (const reference of sale.references) {
    const existing = byReference.get(reference);
    byReference.set(reference, existing === undefined || existing?.id === sale.id ? sale : null);
  }
  let matched = 0;
  for (let i = 0; i < payments.length; i += 8) {
    await Promise.all(payments.slice(i, i + 8).map(async payment => {
      const sale = byReference.get(payment.transactionCode || payment.id) ?? byReference.get(payment.id);
      if (sale) {
        matched++;
        payment.saleId = sale.id;
        payment.items = sale.items;
        payment.itemsComplete = sale.complete;
      } else if (Date.now() < deadline) {
        payment.items = await receiptItems(merchant, payment, token, deadline);
        payment.itemsComplete = payment.items.length > 0 ? payment.items.every(item => item.nonProduct || countable(item)) : generic.test(payment.summary ?? "");
      }
    }));
  }
  // Aggregate diagnostics only; no product, payment, customer or credential data.
  console.info("SumUp item coverage", { payments: payments.length, matchedSales: matched,
    sales: sales.length, saleReferences: byReference.size, withCode: payments.filter(payment => !!payment.transactionCode).length,
    incomplete: payments.filter(payment => !payment.itemsComplete).length });
}

const generic = /^(drinks?|getränke|custom amount|custom item|benutzerdefinierter betrag|freier betrag)$/i;
function countable(item: ReceiptItem) {
  return !item.nonProduct && item.quantity !== null && !generic.test(item.name);
}

// One transaction-backed cocktail pipeline for bestseller, live counter and monthly awards.
async function collectCocktailPayments(merchant:string,token:string,start:number,end:number,deadline:number,preloadedSales?:ItemSale[]){
  const unique=new Map<string,ItemPayment>();
  for(let from=start;from<end;from+=7*86400000){
    for(const payment of await history(merchant,token,from,Math.min(end,from+7*86400000),deadline))unique.set(payment.id,payment);
  }
  const payments=[...unique.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  await attachSaleItems(merchant,token,payments,end,Math.max(0,deadline-Date.now()),preloadedSales);
  const totals=new Map<string,CocktailCount>(),seen=new Set<string>();
  const nights:Record<string,number|null>={};
  let incomplete=0,excluded=0;
  for(const payment of payments){
    if(payment.saleId&&seen.has(payment.saleId))continue;
    if(payment.saleId)seen.add(payment.saleId);
    const date=serviceDate(Date.parse(payment.at));
    if(!Object.hasOwn(nights,date))nights[date]=0;
    const fail=()=>{incomplete++;nights[date]=null;};
    const catalog=payment.items.filter(item=>item.catalogItem===true&&!generic.test(item.name));
    if(payment.items.length&&catalog.length<payment.items.length)excluded++;
    if(!payment.items.length){if(generic.test(payment.summary??""))excluded++;else fail();continue;}
    const cocktails=catalog.filter(item=>isCocktailCategory(item.categories));
    if(!payment.itemsComplete||catalog.some(item=>!item.categories?.length)||
      cocktails.some(item=>!countable(item)||item.quantity===null||!Number.isSafeInteger(item.quantity)||item.quantity<=0)){fail();continue;}
    let count=0;
    for(const item of cocktails){
      const product=sumupCocktail(item.name);
      addCocktail(totals,product,item.quantity!);
      count+=item.quantity!*product.multiplier;
    }
    if(nights[date]!==null)nights[date]+=count;
  }
  const products=sortedCocktails(totals.values());
  return {products,nights,incomplete,excluded,totalQuantity:products.reduce((a,b)=>a+b.quantity,0)};
}
export async function readSumupCocktailNights(merchant:string,token:string,start:number,end:number,deadline=Date.now()+240000,preloadedSales?:ItemSale[]){
  return (await collectCocktailPayments(merchant,token,start,end,deadline,preloadedSales)).nights;
}

async function rankSales(merchant:string,token:string,start:number,now:number,category: "all" | "cocktails" = "all"):Promise<BestsellerFeed> {
  if(category==="cocktails"){
    const result=await collectCocktailPayments(merchant,token,start,now,Date.now()+240000);
    // Keep ALL mapped cocktail products until the combined ranking has merged both sources.
    return {products:result.incomplete?[]:result.products,totalQuantity:result.incomplete?undefined:result.totalQuantity,incomplete:result.incomplete,excluded:result.excluded,asOf:new Date(now).toISOString()};
  }
  const payments = await history(merchant,token,start,now);
  await attachSaleItems(merchant, token, payments, now);
  const totals = new Map<string,{name:string;quantity:number}>();
  const countedSales = new Set<string>();
  let incomplete=0;
  let excluded=0;
  for (const payment of payments) {
    if (payment.saleId && countedSales.has(payment.saleId)) continue;
    if (payment.saleId) countedSales.add(payment.saleId);
    // Free payments remain revenue, but are not individual catalogue products.
    const catalogItems = payment.items.filter(item => item.catalogItem === true && !generic.test(item.name));
    const rankedItems = catalogItems;
    if (payment.items.length && catalogItems.length < payment.items.length) excluded++;
    if (!payment.items.length) {
      if (generic.test(payment.summary ?? "")) excluded++;
      else incomplete++;
      continue;
    }
    if (rankedItems.some(item => !countable(item))) {
      incomplete++;
      continue;
    }
    for (const {name,quantity} of rankedItems) {
      if (quantity===null) continue;
      const key=name.normalize("NFC").toLocaleLowerCase("de");
      const entry=totals.get(key);
      if (entry) entry.quantity+=quantity;
      else totals.set(key,{name,quantity});
    }
  }
  const totalQuantity=[...totals.values()].reduce((sum,item)=>sum+item.quantity,0);
  const products=[...totals.values()].sort((a,b)=>b.quantity-a.quantity || a.name.localeCompare(b.name,"de")).slice(0,10);
  return {products: incomplete ? [] : products,totalQuantity:incomplete?undefined:totalQuantity,incomplete,excluded,asOf:new Date(now).toISOString()};
}

const rankings = new Map<string, { until: number; data: Promise<BestsellerFeed> }>();
export function readBestsellers(merchant: string, token: string, period: BestsellerPeriod = "evening", category: "all" | "cocktails" = "all") {
  const now = Date.now(), start = bestsellerStart(now, period);
  const key = merchant + "/" + category + "/" + period + "/" + start;
  const cached = rankings.get(key);
  if (cached && cached.until > now) return cached.data;
  const data = rankSales(merchant, token, start, now, category);
  if (rankings.size >= 12) rankings.delete(rankings.keys().next().value!);
  const entry = { until: Infinity, data };
  rankings.set(key, entry);
  data.then(result => { entry.until = Date.now() + (category==="cocktails"&&result.incomplete?12000:period === "evening" ? minute : 5 * minute); })
    .catch(() => { if (rankings.get(key) === entry) rankings.delete(key); });
  return data;
}

let eveningHistory: { merchant: string; end: number; expires: number; payments: Promise<Payment[]> } | undefined;

let liveEvening: { merchant: string; start: number; expires: number; payments: Promise<Payment[]> } | undefined;

export async function readBarEvenings(merchant: string, token: string) {
  const now = Date.now();
  const end = serviceStart(now);
  if (!eveningHistory || eveningHistory.merchant !== merchant || eveningHistory.end !== end || eveningHistory.expires <= Date.now()) {
    let start = end;
    for (let i = 0; i < 14; i++) start = serviceStart(start - 1);
    const payments = history(merchant, token, start, end);
    eveningHistory = { merchant, end, expires: Date.now() + 10 * minute, payments };
    payments.catch(() => { if (eveningHistory?.payments === payments) eveningHistory = undefined; });
  }
  if (!liveEvening || liveEvening.merchant !== merchant || liveEvening.start !== end || liveEvening.expires <= now) {
    const payments = history(merchant, token, end, now);
    liveEvening = { merchant, start: end, expires: now + minute, payments };
    payments.catch(() => { if (liveEvening?.payments === payments) liveEvening = undefined; });
  }
  const [completed, current] = await Promise.all([eveningHistory.payments, liveEvening.payments]);
  const groups = new Map<string, Payment[]>();
  for (const payment of [...completed, ...current]) {
    if (payment.currency !== "EUR" || payment.amount <= 0) continue;
    const date = serviceDate(Date.parse(payment.at));
    const rows = groups.get(date);
    if (rows) rows.push(payment);
    else groups.set(date, [payment]);
  }
  // The only sale on this service night was the confirmed €3 test.
  const testNight = groups.get("2026-11-16");
  if (testNight?.length === 1 && Math.round(testNight[0].amount * 100) === 300) {
    groups.delete("2026-11-16");
  }
  return { nights: [...groups.keys()].sort().map(date => {
    const rows = groups.get(date)!;
    return { date, live: date === serviceDate(now), payments: rows.length, cents: rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) };
  }) };
}

// Independent range for the format battle; existing live bar and 14-day view are unchanged.
export async function readBattleRevenue(merchant:string,token:string,start:number,end:number):Promise<Record<string,number>> {
  const totals:Record<string,number>={};
  if(end<=start)return totals;
  // Keep monthly ranges below the per-request pagination budget. Half-open windows avoid duplicates.
  for(let from=start;from<end;from+=7*86400000){
  for(const payment of await history(merchant,token,from,Math.min(end,from+7*86400000))) {
    if(payment.currency!=="EUR"||payment.amount<=0)continue;
    const date=serviceDate(Date.parse(payment.at));
    totals[date]=(totals[date]??0)+Math.round(payment.amount*100);
  }
  }
  return totals;
}

// Completed service-night cocktail quantity for the Counter comparison.
export async function readCocktailRange(merchant:string,token:string,start:number,end:number){
  const result=await rankSales(merchant,token,start,end,"cocktails");
  if(result.incomplete || typeof result.totalQuantity!=="number")throw new Error("Incomplete cocktail history");
  return result.totalQuantity;
}
