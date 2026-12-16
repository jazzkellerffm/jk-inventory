"use client";
import { TicketLoader } from "./ticket-loader";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { Check, ChevronDown, ClipboardList, Download } from "lucide-react";
import type { Booking, TicketNight } from "@/lib/staff/tickets";
import { groupServiceBookings, type DisplayBooking } from "@/lib/staff/service-display-groups";
import { serviceTicketSummary } from "@/lib/staff/service-ticket-summary";
import { displayBookingName } from "@/lib/staff/display-name";

import { ticketCategory, combine, includedSupply, packageSize, type Supply } from "@/lib/staff/entitlements";

const date = new Intl.DateTimeFormat("de-DE",{day:"2-digit",month:"2-digit",timeZone:"Europe/Berlin"});
const categories = ["Club","Club Plus","Premium","VIP","Weitere Tickets"];
function category(ticket:string) {
  const label = ticketCategory(ticket);
  return label === "Worldstar VIP" ? "VIP" : label;
}

function demoBookings(night:TicketNight):Booking[] {
  const names = ["Meyer","Sommer","Klein","Berger","Roth","Winter","Graf","Fischer","König","Becker","Koch","Wolf","Braun","Weber","Lange"];
  const result:Booking[]=[];
  let drinks=night.drinks, other=night.guests-drinks;
  while (other>0 || drinks>0) {
    const i=result.length;
    const plus=drinks>0 && (other===0 || i%2===1);
    const size=Math.min(plus ? drinks : other, i===0 ? 2 : 4);
    const type=plus ? (i%4===1 ? "Club PLUS" : "Premium") : i===2 ? "VIP Table" : "Club";
    const ticket=type+" – "+size+" Guests"+(plus ? " · incl. "+size+" Drinks" : type==="VIP Table" ? " · incl. 1 Bottle Crémant" : "");
    result.push({id:"demo-"+i,name:names[i%names.length],tickets:[ticket],checkedIn:i%2===0,extras:i===0 ? [{label:"Hummus-Platte",quantity:2,kind:"food"},{label:"Flasche Crémant",quantity:1,kind:"wine"}] : []});
    if (plus) drinks-=size; else other-=size;
  }
  return result;
}

function guestCount(tickets:string[]) {
  const known=tickets.map(packageSize);
  const total=known.reduce((sum,n)=>sum+n,0);
  return known.includes(0) ? total+" Gäste + ungeklärte Paketgröße" : total+(total===1 ? " Gast" : " Gäste");
}

function TicketSummary({rows}:{rows:Booking[]}) {
  const tickets=rows.flatMap(row=>row.tickets);
  const summary=serviceTicketSummary(tickets);
  if (!summary.length) return null;
  const sizes=[...new Set(summary.flatMap(item=>item.packages.map(p=>p.size)))].sort((a,b)=>a-b);
  const singles=summary.reduce((sum,item)=>sum+item.singles,0);
  return <section className="service-ticket-summary" aria-label="Gebuchte Tickets für diesen Abend">
    <details className="service-ticket-disclosure">
    <summary className="service-ticket-totals">
      <strong>{guestCount(tickets)}</strong>
      <span>{rows.length} {rows.length===1 ? "Buchung" : "Buchungen"}</span>
      {singles>0 && <span className="service-single-count">{singles} {singles===1 ? "Einzelticket" : "Einzeltickets"}</span>}
      <ChevronDown size={18} aria-hidden="true"/>
    </summary>
    <ul className="service-ticket-rows">{summary.map(item=><li key={item.category}>
      <strong>{item.category}</strong>
      <span className="service-category-guests">{item.guests}{item.unknown>0 ? "+" : ""} {item.guests===1 && !item.unknown ? "Gast" : "Gäste"}</span>
      <small className="service-category-tickets">{item.tickets} {item.tickets===1 ? "Ticket" : "Tickets"}</small>
      {item.unknown>0 && <small className="service-ticket-unknown">{item.unknown} {item.unknown===1 ? "Paketgröße" : "Paketgrößen"} ungeklärt</small>}
    </li>)}</ul>
    <details className="service-package-details">
      <summary>Ticketgrößen</summary>
      {sizes.length>0 && <div className="service-size-scroll" role="region" aria-label="Ticketgrößen nach Kategorie" tabIndex={0}>
        <table className="service-size-table">
          <caption>Anzahl gebuchter Tickets je Größe</caption>
          <thead><tr><th scope="col">Kategorie</th>{sizes.map(size=><th scope="col" key={size}>{size===1 ? "Einzel" : size+"er"}</th>)}</tr></thead>
          <tbody>{summary.map(item=><tr key={item.category}>
            <th scope="row">{item.category}</th>
            {sizes.map(size=><td key={size}>{item.packages.find(p=>p.size===size)?.count ?? "–"}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
      {summary.filter(item=>item.unknown>0).map(item=><p className="service-size-note" key={item.category}>{item.category}: {item.unknown} {item.unknown===1 ? "Ticketgröße" : "Ticketgrößen"} ungeklärt.</p>)}
    </details>
    </details>
  </section>;
}

function BookingName({row}:{row:Booking | DisplayBooking}) {
  const count="bookingCount" in row ? row.bookingCount : 1;
  const checked="checkedInBookings" in row ? row.checkedInBookings : Number(row.checkedIn);
  return <div className="booking-name"><strong>{displayBookingName(row.name)}</strong>
    {count>1 && <small>{count} Buchungen</small>}
    {row.checkedIn ? <span className="checkin-pill"><Check size={13} aria-hidden="true"/>Checked in</span> :
      checked>0 && <span className="checkin-pill">{checked} von {count} Buchungen eingecheckt</span>}
  </div>;
}

function GuestList({rows}:{rows:Booking[]}) {
  return <div className="door-guests"><h3>{guestCount(rows.flatMap(row=>row.tickets))} insgesamt</h3>
    {categories.map(label=>{
      const entries=groupServiceBookings(rows.map(row=>({...row,tickets:row.tickets.filter(t=>category(t)===label)}))
        .filter(row=>row.tickets.length));
      if (!entries.length) return null;
      return <section key={label}><header><strong>{label}</strong><span>{guestCount(entries.flatMap(row=>row.tickets))}</span></header>
        {entries.map(row=><article key={row.id}><div className="service-person"><BookingName row={row}/>
          <span className={row.tickets.some(t=>!packageSize(t)) ? "service-guests-unknown" : undefined}>{guestCount(row.tickets)}</span></div><small>{row.tickets.join(" · ")}</small>
          {row.extras.length>0 && <><h4>Vorbestellungen der Buchung</h4><Pills items={row.extras}/></>}
          <Pills items={row.tickets.flatMap(includedSupply)}/></article>)}</section>;
    })}</div>;
}

function Pills({items}:{items:Supply[]}) {
  if (!items.length) return null;
  return <div className="service-pills">{combine(items).map(item =>
    <span key={item.kind+item.label} data-kind={item.kind}>{item.quantity} × {item.label}{item.kind==="included" ? " inklusive" : ""}</span>
  )}</div>;
}

function List({night,example,view,setView}:{night:TicketNight;example:boolean;view:string;setView:(v:string)=>void}) {
  const id=night.id;
  const [rows,setRows] = useState<Booking[] | null>(()=>example ? demoBookings(night) : null);
  const [error,setError] = useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState("");
  async function download(){
    setExporting(true);setExportError("");
    try{
      const res=await fetch("/api/staff/service/csv?event="+encodeURIComponent(id),{cache:"no-store"});
      if(!res.ok){const data=await res.json();throw new Error(data.error||"CSV-Export fehlgeschlagen.");}
      const blob=await res.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");
      a.href=url;a.download=res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1]||"JK-Gaesteliste.csv";
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setExportError(e instanceof Error?e.message:"CSV-Export fehlgeschlagen.");}
    finally{setExporting(false);}
  }
  useEffect(()=>{
    if (example) return;
    const controller=new AbortController();
    let busy=false;
    async function update() {
      if (busy || document.hidden) return;
      busy=true;setRefreshing(true);
      try {
        const res=await fetch("/api/staff/service?event="+encodeURIComponent(id),{cache:"no-store",signal:controller.signal});
        if(res.status===401) { window.location.replace("/staff"); return; }
        if(!res.ok) throw new Error();
        const data:Booking[]=await res.json();
        if(!controller.signal.aborted){setRows(data);setError(false);}
      } catch {if(!controller.signal.aborted)setError(true);}
      finally {busy=false;if(!controller.signal.aborted)setRefreshing(false);}
    }
    void update();
    const timer=setInterval(update,60000);
    document.addEventListener("visibilitychange",update);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",update);};
  },[id,example]);
  const supplies = rows?.flatMap(row => [...row.extras,...row.tickets.flatMap(includedSupply)]) ?? [];
  const visible = rows ? groupServiceBookings(rows).filter(row => view === "Gästeliste" || row.extras.length || row.tickets.some(ticket=>includedSupply(ticket).length)) : undefined;
  const bottles = supplies.reduce((total,item) => total + (item.label.startsWith("Flasche ") ? item.quantity : 0),0);
  return <>
    {rows && <TicketSummary rows={rows}/>}
    <div className="service-view-toolbar">
      <div className="service-switch" role="group" aria-label="Ansicht">{["Vorbestellungen","Gästeliste"].map(label =>
        <button type="button" key={label} aria-pressed={view===label} onClick={()=>setView(label)}>{label}</button>)}</div>
      {!example && <button className="service-csv-button" type="button" onClick={download} disabled={exporting}
        aria-label={exporting ? "CSV wird erstellt" : "Aktuelle Gästeliste als CSV herunterladen"} title="Gästeliste als CSV herunterladen">
        <Download size={16} aria-hidden="true"/> CSV
      </button>}
    </div>
    <div className="service-meta-row">
      {rows && rows.length>0 && <p className="checkin-total">{rows.filter(row=>row.checkedIn).length} von {rows.length} Buchungen eingecheckt</p>}
      <span className="service-refresh-status" role="status">{exporting ? "Gästeliste wird erstellt …" : error ? "Aktualisierung fehlgeschlagen." : refreshing && rows ? "Aktualisiert …" : ""}</span>
    </div>
    {exportError && <p role="alert">{exportError}</p>}
    {!rows && !error && <TicketLoader label="Buchungen werden geladen"/>}
    {view === "Vorbestellungen" && supplies.length > 0 && <div className="service-prep">
      <h3>Für die Vorbereitung</h3><Pills items={supplies}/>
      {bottles > 0 && <small>{bottles} {bottles===1 ? "Flasche" : "Flaschen"} insgesamt bereitstellen</small>}</div>}
    {!error && visible?.length===0 && <p>{view === "Vorbestellungen" ? "Keine Vorbestellungen oder Flaschen- und Glasleistungen für diesen Abend." : "Keine Buchungen für diesen Termin."}</p>}
    {view==="Gästeliste" && rows && rows.length>0 && <GuestList rows={rows}/>}
    {view==="Vorbestellungen" && visible?.map(row=>{
      const included = row.tickets.flatMap(includedSupply);
      const sizes = row.tickets.map(packageSize);
      return <article key={row.id}><div className="service-person"><BookingName row={row}/>
        {sizes.length>0 && sizes.every(Boolean) && <span>{sizes.reduce((a,b)=>a+b,0)} Gäste</span>}</div>
        <small>{row.tickets.join(" · ")}</small>
        {row.extras.length>0 && <><h4>Bezahlte Vorbestellungen</h4><Pills items={row.extras}/></>}
        {included.length>0 && <><h4>Inklusivleistung</h4><Pills items={included}/></>}
      </article>;
    })}</>;

}

export type ServicePlanHandle = { openEvent: (id:string) => void };

export function ServicePlan({nights,example,defaultId,state,ref}:{nights:TicketNight[];example:boolean;defaultId?:string;state:string;ref?:Ref<ServicePlanHandle>}){
  const [view,setView] = useState("Vorbestellungen");
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState("");
  const [jump,setJump]=useState(0);
  const section=useRef<HTMLDetailsElement>(null);
  useImperativeHandle(ref,()=>({openEvent(eventId){
    if (!nights.some(n=>n.id===eventId)) return;
    setSelected(eventId);
    setView("Vorbestellungen");
    setOpen(true);
    setJump(value=>value+1);
  }}),[nights]);
  useLayoutEffect(()=>{
    if (!jump || !section.current) return;
    section.current.scrollIntoView({block:"start",behavior:"instant"});
    section.current.querySelector("summary")?.focus({preventScroll:true});
  },[jump]);
  const night=nights.find(n=>n.id===(selected || defaultId)) ?? nights[0];
  const id=night?.id;
  return <details ref={section} id="service-door" className="staff-panel staff-service" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><ClipboardList size={20}/> Service &amp; Door</summary>
    {open && id && <><div className="service-event-field">
      <label htmlFor="service-event">Veranstaltung</label>
      <select id="service-event" value={id} onChange={e=>setSelected(e.target.value)}>
        {nights.map(n=><option key={n.id} value={n.id}>{date.format(n.start*1000)} · {n.name}</option>)}
      </select>
    </div>
      {view==="Vorbestellungen" && <div className="service-included-count">
        <span>Gebuchte Included Drinks {state==="unavailable" && <small>· Letzter Stand</small>}</span>
        <strong>{night.unknown ? "≥ " : ""}{night.drinks}</strong>
      </div>}
      <List key={id} night={night} example={example} view={view} setView={setView}/></>}
    {open && !id && (state==="loading" ? <TicketLoader label="Veranstaltungen aus Ticket Tailor werden geladen"/> :
      state==="unavailable" ? <p role="status">Ticket Tailor ist gerade nicht erreichbar. Die Termine werden automatisch erneut geladen.</p> :
      state==="setup" ? <p>Ticket Tailor ist noch nicht verbunden.</p> :
      <p>Keine Veranstaltungen für diesen Zeitraum vorhanden.</p>)}
  </details>;
}
