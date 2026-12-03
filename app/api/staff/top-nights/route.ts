import { hasSession } from "@/lib/staff/session";
import { serviceDate, serviceStart } from "@/lib/staff/service-day";
import { readBattleRevenue } from "@/lib/staff/sumup";
import { privateMemo } from "@/lib/staff/admin/private-cache";
import { partitionPerformanceEvents, type BattleEvent } from "@/lib/staff/battle-math";
export const maxDuration=120;
async function eventNames(month:string):Promise<Record<string,string>>{
 const key=process.env.TICKET_TAILOR_API_KEY?.trim();
 if(!key)return {};
 const auth="Basic "+Buffer.from(key+":").toString("base64");
 const query=new URLSearchParams({limit:"100"}),seen=new Set<string>(),events=new Map<string,BattleEvent>();
 for(let i=0;i<150;i++){
  const res=await fetch("https://api.tickettailor.com/v1/events?"+query,{headers:{Authorization:auth},cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error("Events unavailable");
  const body=await res.json();
  if(!Array.isArray(body.data))throw Error("Invalid events");
  for(const event of body.data)if(event.start?.date?.startsWith(month)&&typeof event.name==="string")events.set(event.id,event);
  if(!body.links?.next){
   const names:Record<string,string[]>={};
   for(const e of partitionPerformanceEvents([...events.values()]).active)(names[e.start.date]??=[]).push(e.name);
   return Object.fromEntries(Object.entries(names).map(([date,list])=>[date,list.join(" · ")]));
  }
  const cursor=new URL(body.links.next,"https://api.tickettailor.com").searchParams.get("starting_after");
  if(!cursor||seen.has(cursor))throw Error("Incomplete events");
  seen.add(cursor);query.set("starting_after",cursor);
 }
 throw Error("Event page limit");
}
async function collect(month:string,merchant:string,token:string,origin:string,key:string){
 const today=serviceDate(Date.now());
 const start=serviceStart(Date.parse(month+"-01T12:00:00Z"));
 const end=Math.min(serviceStart(Date.now()),serviceStart(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1,12)));
 if(end<=start)return {month,nights:[],bummer:null,bummers:[]};
 const revenuePromise=readBattleRevenue(merchant,token,start,end);
 const includedPromise=(async()=>{
  const counts:Record<string,number>={};
  const url=new URL("/rest/v1/orders",origin);
  url.searchParams.set("select","id,created_at,items");
  url.searchParams.append("created_at","gte."+new Date(start).toISOString());
  url.searchParams.append("created_at","lt."+new Date(end).toISOString());
  url.searchParams.set("status","in.(open,served)");
  url.searchParams.set("order","created_at.asc,id.asc");
  url.searchParams.set("limit","500");
  const seen=new Set<string>();
  for(let offset=0;offset<10000;offset+=500){
   url.searchParams.set("offset",String(offset));
   const res=await fetch(url,{headers:{apikey:key},cache:"no-store",signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error("Included Drinks unavailable");
   const rows=await res.json();
   if(!Array.isArray(rows))throw Error("Invalid orders");
   for(const row of rows){
    if(typeof row.id!=="string"||seen.has(row.id)||!Number.isFinite(Date.parse(row.created_at))||!Array.isArray(row.items))throw Error("Incomplete orders");
    seen.add(row.id);
    const date=serviceDate(Date.parse(row.created_at));
    for(const item of row.items){
     if(!Number.isSafeInteger(item.quantity)||item.quantity<=0||!(item.drinkId||item.drinkName))throw Error("Incomplete drink");
     counts[date]=(counts[date]??0)+item.quantity;
    }
   }
   if(rows.length<500)return counts;
  }
  throw Error("Included Drinks page limit");
 })();
 const [revenue,counts,names]=await Promise.all([revenuePromise,includedPromise,eventNames(month).catch(()=>({} as Record<string,string>))]);
 const dates=[...new Set([...Object.keys(revenue),...Object.keys(counts)])];
 const ranked=dates.filter(date=>date.startsWith(month)&&date<today&&!(date==="2026-11-16"&&revenue[date]===300&&!counts[date])).map(date=>({date,name:names[date]??null,sumup:revenue[date]??0,drinks:counts[date]??0,included:(counts[date]??0)*1500})).sort((a,b)=>(b.sumup+b.included)-(a.sumup+a.included)||a.date.localeCompare(b.date)).filter(n=>n.sumup+n.included>0);
 // Require an active event and observed bar activity; never infer a zero-revenue night from missing records.
 const eligible=ranked.filter(n=>!!n.name);
 const bummers=eligible.length>=2?eligible.slice(-3).reverse():[];
 return {month,nights:ranked.slice(0,10),bummer:bummers[0]??null,bummers};
}
export async function GET(request:Request){
 const headers={"Cache-Control":"private, no-store",Vary:"Cookie"};
 if(!(await hasSession()))return Response.json({}, {status:401,headers});
 const current=serviceDate(Date.now()).slice(0,7);
 const month=new URL(request.url).searchParams.get("month")??current;
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month>current||month<"2026-06")return Response.json({}, {status:400,headers});
 const merchant=process.env.SUMUP_MERCHANT_CODE?.trim(),token=process.env.SUMUP_API_KEY?.trim(),origin=process.env.INCLUDED_DRINKS_SUPABASE_URL,key=process.env.INCLUDED_DRINKS_PUBLISHABLE_KEY;
 if(!merchant||!token||!origin||!key)return Response.json({}, {status:503,headers});
 try{return Response.json(await privateMemo("top-nights-v4:"+month,merchant+token+origin+key,300000,()=>collect(month,merchant,token,origin,key)),{headers});}
 catch{return Response.json({}, {status:503,headers});}
}
