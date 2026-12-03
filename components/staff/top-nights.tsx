"use client";
import {useEffect,useState} from "react";
import {ChevronDown} from "lucide-react";
import {TicketLoader} from "./ticket-loader";
import {serviceDate} from "@/lib/staff/service-day";
import styles from "./top-nights.module.css";
type Night={name?:string|null;date:string;sumup:number;included:number;drinks:number};
type Feed={month:string;nights:Night[];bummer?:Night|null;bummers?:Night[]};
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
 const [limit,setLimit]=useState(5);
 const [bummerOpen,setBummerOpen]=useState(false);
 const allRows:Night[]|null=example?[{date:month+"-01",name:"Jazz Jam Session",sumup:110000,included:45000,drinks:30},{date:month+"-02",name:"New York Jazz Bar",sumup:95000,included:30000,drinks:20}]:feed?.month===month?feed.nights:null;
 const rows=allRows?.slice(0,limit)??null;
 const bummers=example?(allRows??[]).slice(-3).reverse():feed?.month===month?(feed.bummers??(feed.bummer?[feed.bummer]:[])):[];
 const toggleBummers=()=>{setBummerOpen(old=>!old);setChosen("");};
 const peak=Math.max(1,...(allRows??[]).map(n=>n.sumup+n.included));
 return <details className={styles.root} onToggle={e=>{setOpen(e.currentTarget.open);if(!e.currentTarget.open){setChosen("");setLimit(5);setBummerOpen(false);}}}><summary>Top {limit} Abende des Monats</summary>
 {open&&<div className={styles.body}>
 <div className={styles.heading}><span>Bar Performance</span><select aria-label="Monat auswählen" value={month} onChange={e=>{setMonth(e.target.value);setChosen("");setBummerOpen(false);setFailed(false);}}>{months.map(m=><option key={m} value={m}>{new Intl.DateTimeFormat("de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(m+"-01T12:00:00Z"))}</option>)}</select></div>
 <div className="service-switch" role="group" aria-label="Anzahl Barabende">{[5,10].map(n=><button key={n} type="button" aria-pressed={limit===n} onClick={()=>{setLimit(n);if(!chosen.startsWith("bummer-")&&!allRows?.slice(0,n).some(row=>row.date===chosen))setChosen("");}}>Top {n}</button>)}</div>
 {failed&&<p role="status">Daten derzeit nicht verfügbar. {rows?"Letzter geladener Stand.":""} <button type="button" onClick={()=>setRetry(x=>x+1)}>Erneut laden</button></p>}
 {!rows&&!failed?<TicketLoader label="Barabende werden geladen"/>:rows?.length?<div className={styles.chart}>{rows.map((n,i)=><div className={styles.night} key={n.date}><button type="button" aria-expanded={chosen===n.date} aria-controls={"top-night-"+n.date} aria-label={date(n.date)+", "+(n.name??"Veranstaltung nicht zugeordnet")+", "+euro.format((n.sumup+n.included)/100)} onClick={()=>setChosen(old=>old===n.date?"":n.date)}><div className={styles.rowLabel}><small>{i+1}.</small><b>{date(n.date)}</b><strong>{euro.format((n.sumup+n.included)/100)}</strong></div><span className={styles.eventName} title={n.name??undefined}>{n.name??"Veranstaltung nicht zugeordnet"}</span><div className={styles.track}><div className={styles.fill} style={{width:(n.sumup+n.included)/peak*100+"%"}}>{n.included>0&&<i style={{width:n.included/(n.sumup+n.included)*100+"%"}}/>}</div></div></button>
 <div id={"top-night-"+n.date} className={styles.expansion} data-open={chosen===n.date} aria-hidden={chosen!==n.date}><div className={styles.expansionInner}><div className={styles.legend}>
 <small className={styles.selectedDate}>{n.name??"Veranstaltung nicht zugeordnet"}</small>
 <div><small>SumUp</small><b>{euro.format(n.sumup/100)}</b></div><div><small>Included Drinks · {n.drinks}</small><b>{euro.format(n.included/100)}</b></div>
 </div></div></div></div>)}</div>:rows?<p>Noch keine abgeschlossenen Barabende.</p>:null}
 {bummers.length>0&&<section className={styles.bummer} aria-label="The Bummers">
 <h3><button type="button" className={styles.bummerHeading} aria-expanded={bummerOpen} onClick={toggleBummers}>The Bummers<ChevronDown size={16} aria-hidden="true"/></button></h3>
 {(bummerOpen?bummers:bummers.slice(0,1)).map(night=>{
 const id="bummer-"+night.date;
 return <div key={id} className={styles.bummerNight}>
 <button type="button" className={styles.bummerButton} aria-expanded={chosen===id} aria-controls={"top-night-"+id} onClick={()=>{if(!bummerOpen)setBummerOpen(true);setChosen(old=>old===id?"":id);}}>
 <div className={styles.rowLabel}><b>{date(night.date)}</b><strong>{euro.format((night.sumup+night.included)/100)}</strong></div>
 <span className={styles.eventName} title={night.name??undefined}>{night.name}</span>
 <div className={styles.track}><div className={styles.fill} style={{width:Math.min(100,(night.sumup+night.included)/peak*100)+"%"}}/></div>
 </button>
 <div id={"top-night-"+id} className={styles.expansion} data-open={chosen===id} aria-hidden={chosen!==id}><div className={styles.expansionInner}><div className={styles.legend}>
 <small className={styles.selectedDate}>{night.name}</small>
 <div><small>SumUp</small><b>{euro.format(night.sumup/100)}</b></div><div><small>Included Drinks · {night.drinks}</small><b>{euro.format(night.included/100)}</b></div>
 </div></div></div></div>;
 })}
 <small>{bummerOpen?"Schwächste erfasste Veranstaltungsabende":"Schwächster erfasster Veranstaltungsabend"} des Monats</small>
 </section>}
 <small>{example?"Beispieldaten · ":""}Abgeschlossene Abende · Tageswechsel 03:00 Uhr. Included Drinks kalkulatorisch 15 € je bestelltem Drink, kein zusätzlicher Zahlungsumsatz.</small>
 </div>}</details>;
}
