'use client';
import { useEffect, useId, useState } from 'react';
import { ChevronDown, TrendingUp } from 'lucide-react';
import { PackageMixSummary } from './package-mix';
import { TicketLoader } from './ticket-loader';
import type { RadarFeed } from '@/lib/staff/admin/pricing-radar-math';

const dateLabel = new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
export function PricingRadar({onExpired}:{onExpired:()=>void}) {
 const [open,setOpen]=useState(false),[feed,setFeed]=useState<RadarFeed|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 const id=useId();
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();let running=false;
  async function load(){
   if(running||controller.signal.aborted||document.hidden)return;
   running=true;setBusy(true);setFailed(false);
   try{
    const response=await fetch('/api/staff/admin/pricing-radar',{cache:'no-store',signal:controller.signal});
    if(response.status===401){onExpired();return;}
    if(!response.ok)throw Error();
    const result:RadarFeed=await response.json();
    if(!controller.signal.aborted)setFeed(result);
   }catch{if(!controller.signal.aborted)setFailed(true);}
   finally{running=false;if(!controller.signal.aborted)setBusy(false);}
  }
  const initial=window.setTimeout(()=>void load(),0),timer=window.setInterval(()=>void load(),300000);
  document.addEventListener('visibilitychange',load);
  return()=>{controller.abort();window.clearTimeout(initial);window.clearInterval(timer);document.removeEventListener('visibilitychange',load);};
 },[open,retry,onExpired]);
 return <section className="pricing-radar" aria-label="Pricing Radar">
  <h2><button type="button" className="pricing-radar-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}><TrendingUp size={19} aria-hidden="true"/><span>Pricing Radar<small>Preisoptimierung · kommende 6 Wochen</small></span><ChevronDown size={20} aria-hidden="true"/></button></h2>
  <div id={id} hidden={!open}>
   {!feed&&!failed&&<TicketLoader label="Nachfrage wird geprüft"/>}
   {failed&&<p className="pricing-radar-note" role="status">Aktualisierung fehlgeschlagen.{feed?' Letzter geladener Stand.':''} <button type="button" onClick={()=>setRetry(n=>n+1)}>Erneut laden</button></p>}
   {feed&&<>
    {feed.candidates.length===0&&<p className="pricing-radar-note">{feed.skipped?'Keine Empfehlung aus vollständig geprüften Daten.':'Aktuell keine Pricing Opportunities.'}</p>}
    <ol className="pricing-radar-list">{feed.candidates.map(n=><li key={n.id}>
      <div className="pricing-radar-date"><time dateTime={n.date}>{dateLabel.format(new Date(n.date+'T12:00:00Z'))}</time><span>{n.recent===null?'Zuwachs offen':'+'+n.recent+' in 7 Tagen'}</span></div>
      <div className="pricing-radar-event"><div><b>{n.name}</b><small>Noch {n.days} {n.days===1?'Tag':'Tage'}</small></div><strong>{n.guests}</strong></div>
      <div className="pricing-radar-track" aria-hidden="true"><div style={{width:Math.min(100,n.guests/60*100)+'%'}}>{n.recent!==null&&n.recent>0&&<i style={{width:Math.min(100,n.recent/n.guests*100)+'%'}}/>}</div></div>
      <p className="pricing-radar-reason">{n.reason} · {Math.round(n.guests/60*100)} % des Planungswerts</p>
      {n.packageMix && <PackageMixSummary mix={n.packageMix}/>}
    </li>)}</ol>
    {feed.skipped>0&&<p className="pricing-radar-note" role="status">{feed.skipped} {feed.skipped===1?'Termin nicht vollständig prüfbar':'Termine nicht vollständig prüfbar'}.</p>}
    <p className="pricing-radar-note">Stand {new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'}).format(feed.asOf)}{busy?' · aktualisiert …':''}</p>
   </>}
   <p className="pricing-radar-note">Planungswert 60 Gäste, keine garantierte Restkapazität. Preise im Finance OS prüfen · keine automatischen Änderungen.</p>
  </div>
 </section>;
}
