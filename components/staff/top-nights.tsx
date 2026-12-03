"use client";
import {useEffect,useState} from "react";
import {TicketLoader} from "./ticket-loader";
import {serviceDate} from "@/lib/staff/service-day";
import styles from "./top-nights.module.css";
type Night={date:string;sumup:number;included:number;drinks:number};
type Feed={month:string;nights:Night[]};
const euro=new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"});
const dateLabel=new Intl.DateTimeFormat("de-DE",{weekday:"short",day:"2-digit",month:"2-digit",timeZone:"UTC"});
const date=(s:string)=>dateLabel.format(new Date(s+"T12:00:00Z"));
export function TopNights({example}:{example:boolean}){
 const current=serviceDate(Date.now()).slice(0,7);
 const [month,setMonth]=useState(current),[open,setOpen]=useState(false),[feed,setFeed]=useState<Feed|null>(null),[failed,setFailed]=useState(false),[chosen,setChosen]=useState(""),[retry,setRetry]=useState(0);
 const months:string[]=[];for(let d=new Date(current+"-01T12:00:00Z");d.toISOString().slice(0,7)>="2026-06";d.setUTCMonth(d.getUTCMonth()-1))months.push(d.toISOString().slice(0,7));
 useEffect(()=>{
  if(!open||example)return;
  const abort=new AbortController();let busy=false;
  async function load(){if(busy||document.hidden)return;busy=true;try{const r=await fetch("/api/staff/top-nights?month="+month,{cache:"no-store",signal:abort.signal});if(r.status===401){window.location.replace("/staff");return;}if(!r.ok)throw Error();const data:Feed=await r.json();if(!abort.signal.aborted){setFeed(data);setFailed(false);}}catch{if(!abort.signal.aborted)setFailed(true);}finally{busy=false;}}
  void load();const timer=setInterval(load,300000);return()=>{abort.abort();clearInterval(timer);};
 },[open,example,month,retry]);
 const rows=example?[{date:month+"-01",sumup:110000,included:45000,drinks:30},{date:month+"-02",sumup:95000,included:30000,drinks:20}]:feed?.month===month?feed.nights:null;
 const selected=rows?.find(n=>n.date===chosen)??rows?.[0];
 const peak=Math.max(1,...(rows??[]).map(n=>n.sumup+n.included));
 return <details className={styles.root} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Top 5 Abende des Monats</summary>
 {open&&<div className={styles.body}>
 <div className={styles.heading}><span>Bar Performance</span><select aria-label="Monat auswählen" value={month} onChange={e=>{setMonth(e.target.value);setChosen("");setFailed(false);}}>{months.map(m=><option key={m} value={m}>{new Intl.DateTimeFormat("de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(m+"-01T12:00:00Z"))}</option>)}</select></div>
 {failed&&<p role="status">Daten derzeit nicht verfügbar. {rows?"Letzter geladener Stand.":""} <button type="button" onClick={()=>setRetry(x=>x+1)}>Erneut laden</button></p>}
 {!rows&&!failed?<TicketLoader label="Barabende werden geladen"/>:selected&&rows?<><div className={styles.total}><b>{date(selected.date)}</b><strong>{euro.format((selected.sumup+selected.included)/100)}</strong></div>
 <div className={styles.chart}>{rows.map(n=><button type="button" key={n.date} aria-pressed={selected.date===n.date} aria-label={date(n.date)+", "+euro.format((n.sumup+n.included)/100)} onClick={()=>setChosen(n.date)}><div className={styles.space}><div className={styles.stack} style={{height:Math.max(2,(n.sumup+n.included)/peak*100)+"%"}}><i style={{flex:n.included}}/><i style={{flex:n.sumup}}/></div></div><small>{n.date.slice(8)}.{n.date.slice(5,7)}.</small></button>)}</div>
 <div className={styles.legend}><div><small>SumUp</small><b>{euro.format(selected.sumup/100)}</b></div><div><small>Included Drinks · {selected.drinks}</small><b>{euro.format(selected.included/100)}</b></div></div></>:rows?<p>Noch keine abgeschlossenen Barabende.</p>:null}
 <small>{example?"Beispieldaten · ":""}Abgeschlossene Abende · Tageswechsel 03:00 Uhr. Included Drinks kalkulatorisch 15 € je bestelltem Drink, kein zusätzlicher Zahlungsumsatz.</small>
 </div>}</details>;
}
