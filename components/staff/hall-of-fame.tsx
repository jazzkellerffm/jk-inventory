'use client';
import { useState, useRef, useEffect, useId } from 'react';
import { ChevronDown, ChevronRight, Martini, Users, ChartNoAxesCombined, Utensils, Wine, Coins } from 'lucide-react';
import type { AdminSummary } from '@/lib/staff/admin/data';
import { buildHall, rank, series, euroInput, type Night, type Costs, type Metric, type SalesMix } from '@/lib/staff/admin/hall';
import { historyMonth } from '@/lib/staff/admin/history-window';
import { CrewExport } from './crew-export';
import s from './hall-of-fame.module.css';

const money = new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const euro = (n?:number|null) => n == null ? '–' : money.format(n/100);
const date = (d:string) => d.slice(8)+'.'+d.slice(5,7)+'.';
const full = (d:string) => new Date(d+'T12:00Z').toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
const monthLabel = (m:string) => new Date(m+'-01T12:00Z').toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'});
const metrics = {gross:'Brutto',net:'Netto',margin:'Deckungsbeitrag'};
const fields = {band:'Gagen',team:'Personal',other:'Übrige variable Kosten'};
const colors = ['#246557','#a95d39','#7a638d','#9c7416','#53789c','#a44267'];

function Trophy() {
  const id = useId();
  return <svg className={s.trophy} viewBox="0 0 116 102" aria-hidden="true">
    <defs><linearGradient id={id}><stop stopColor="#ae722f"/><stop offset=".24" stopColor="#ffe7a7"/><stop offset=".42" stopColor="#fff7d4"/><stop offset=".67" stopColor="#d59d49"/><stop offset="1" stopColor="#ffe9a7"/></linearGradient></defs>
    <g stroke={'url(#'+id+')'} strokeWidth="5" fill="none">
      <path d="M37 24H16Q15 54 48 54M79 24H100Q101 54 68 54"/>
    </g>
    <g fill={'url(#'+id+')'}>
      <path d="M30 14H86Q84 54 63 61V71Q63 76 75 78V83H41V78Q53 76 53 71V61Q32 54 30 14"/>
      <rect x="28" y="12" width="60" height="5" rx="2.5"/><rect x="36" y="85" width="44" height="6" rx="2"/>
      <path d="m15 59 2 7 7 2-7 2-2 7-2-7-7-2 7-2zM101 1l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>
    </g>
    <path d="m58 23 3.5 8 9 1-7 6 2 9-7.5-5-7.5 5 2-9-7-6 9-1z" fill="#835421"/>
    <path d="M33 18H83M44 79H72" stroke="#a06d32" strokeWidth="1.5"/>
  </svg>;
}

function HourChart({night}:{night:Night}) {
  const hours = Object.entries(night.hours).sort(([a],[b]) => (+a+21)%24 - (+b+21)%24);
  if (!hours.length) return null;
  const max = Math.max(1,...hours.map(([,v])=>Math.abs(v)));
  return <details className={s.group}><summary>SumUp nach Uhrzeit <ChevronDown size={18}/></summary>
    {hours.map(([h,v])=><div key={h} className={s.hour}><span>{h} Uhr</span><i><em style={{width:Math.abs(v)/max*100+'%'}}/></i><b>{euro(v)}</b></div>)}
    <small>Stunden mit Zahlungen · Berliner Zeit bis 03 Uhr</small>
  </details>;
}

function Graphs({nights, choose, selected}:{nights:Night[];choose:(date:string)=>void;selected:string}) {
  const formats = [...new Set(nights.map(n=>n.format))].map((name,i)=>{
    const rows = nights.filter(n=>n.format===name);
    return {name,color:colors[i%colors.length],count:rows.length,avg:Math.round(rows.reduce((a,n)=>a+n.gross,0)/rows.length)};
  }).sort((a,b)=>b.avg-a.avg);
  const known = nights.filter(n=>n.guests && n.spend!==null);
  const maxX = Math.max(10,...known.map(n=>n.guests!)), maxY = Math.max(100,...known.map(n=>n.spend!));
  const [picked,setPicked] = useState('');
  const point = known.find(n=>n.date===(picked || selected)) ?? known.at(-1);
  return <details className={s.group}><summary>Format Battle & Gäste <ChevronDown size={18}/></summary>
    <h4>Ø Brutto pro Abend</h4>
    {formats.map(f=><div className={s.format} key={f.name}>
      <div className={s.row}><span><i style={{background:f.color}}/>{f.name} · {f.count}×</span><b>{euro(f.avg)}</b></div>
      <div className={s.track}><em style={{background:f.color,width:Math.max(0,f.avg)/Math.max(1,formats[0].avg)*100+'%'}}/></div>
    </div>)}
    <small>Nach Veranstaltungstitel gruppiert. Sonstige Freitage und Samstage zählen als Weekend.</small>
    {point && <><h4>SumUp pro gebuchtem Gast</h4>
      <div className={s.scatter}>
        <span>{euro(maxY)}</span><span>0 €</span>
        {known.map(n=><button type="button" key={n.date} aria-label={full(n.date)+' · '+n.name+' · '+n.guests+' Gäste · '+euro(n.spend)}
          aria-pressed={point.date===n.date} onClick={()=>setPicked(n.date)}
          style={{left:100*n.guests!/maxX+'%',bottom:100*Math.max(0,n.spend!)/maxY+'%',color:formats.find(f=>f.name===n.format)?.color}}/>)}
      </div>
      <div className={s.axis}><span>0</span><span>{maxX} Gäste</span></div>
      <select aria-label="Abend im Diagramm" value={point.date} onChange={e=>setPicked(e.target.value)}>
        {known.map(n=><option key={n.date} value={n.date}>{full(n.date)} · {n.name}</option>)}
      </select>
      <button type="button" className={s.row} onClick={()=>choose(point.date)}>{point.guests} Gäste · {euro(point.spend)} pro Gast <ChevronRight size={17}/></button>
    </>}
  </details>;
}

function Trend({data,nights,expired}:{data:AdminSummary;nights:Night[];expired:()=>void}) {
  const [prev,setPrev] = useState<Record<string,number[]>>({});
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState(false);
  const controller = useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const months = [-1,-12].map(i=>historyMonth(data.month,i)).filter(m=>m>='2026-06');
  async function load() {
    const c = new AbortController();
    controller.current = c;
    setBusy(true);setFailure(false);
    for(const month of months) {
      if(c.signal.aborted) return;
      if(prev[month]) continue;
      try {
        const res = await fetch('/api/staff/admin/summary?month='+month,{cache:'no-store',signal:c.signal});
        if(res.status===401){expired();return;}
        if(!res.ok) throw Error();
        const result:AdminSummary=await res.json();
        const hall=buildHall(result);
        if(hall.unavailable || !hall.nights.length || month!==result.month) throw Error();
        if(!c.signal.aborted) setPrev(p=>({...p,[month]:series(hall.nights,month,data.asOf)}));
      } catch { if(!c.signal.aborted) setFailure(true); }
    }
    if(!c.signal.aborted) setBusy(false);
  }
  const lines=Object.entries({[data.month]:series(nights,data.month,data.asOf),...prev});
  const max=Math.max(1,...lines.flatMap(([,v])=>v));
  return <details className={s.group}><summary>Monatsverlauf <ChevronDown size={18}/></summary>
    <small>Brutto kumuliert · nur auswertbare Abende</small>
    <svg viewBox="0 0 310 120" className={s.line} role="img" aria-label="Kumulierte Abendwerte nach Kalendertag">
      {[10,35,60,85,110].map(y=><path key={y} d={'M0 '+y+'h310'} stroke="#d4d7cb"/>)}
      {lines.map(([m,v],i)=><polyline key={m} fill="none" stroke={colors[i]} strokeWidth="3" strokeLinejoin="round" strokeDasharray={i?'5 3':undefined}
        points={'0,110 '+v.map((a,j)=>((j+1)*10)+','+(110-100*a/max)).join(' ')}/>)}
    </svg>
    <div className={s.row}><small>01.</small><small>15.</small><small>31.</small></div>
    {lines.map(([m,v],i)=><div key={m} className={s.row}><span><i style={{background:colors[i]}}/>{monthLabel(m)} · bis {v.length}.</span><b>{euro(v.at(-1))}</b></div>)}
    {months.some(m=>!prev[m]) && <button type="button" className={s.action} disabled={busy} onClick={load}>{busy?'Lädt …':failure?'Vergleich erneut laden':months.length>1?'Vormonat und Vorjahr laden':'Vormonat laden'}</button>}
    {failure && <small>Mindestens ein Vergleichsmonat ist nicht verfügbar.</small>}
  </details>;
}

export function HallOfFame({data,onExpired}:{data:AdminSummary;onExpired:()=>void}) {
  const [metric,setMetric]=useState<Metric>('gross');
  const [chosen,setChosen]=useState('');
  const [costs,setCosts]=useState<Record<string,Costs>>({});
  const [sales,setSales]=useState<SalesMix>();
  const [status,setStatus]=useState<'idle'|'busy'|'failed'>('idle');
  const controller=useRef<AbortController|null>(null);
  const detail=useRef<HTMLDetailsElement>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const {nights,missing,issues,unavailable}=buildHall(data,costs);
  const ranked=rank(nights,metric);
  const selected=nights.find(n=>n.date===chosen) ?? ranked[0] ?? nights[0];
  const choose=(d:string)=>{
    setChosen(d);
    if(detail.current) {
      detail.current.open=true;
      detail.current.scrollIntoView({block:'start'});
    }
  };
  async function loadSales() {
    const c=new AbortController();
    controller.current=c;
    setStatus('busy');
    try {
      const r=await fetch('/api/staff/admin/hall?month='+data.month,{cache:'no-store',signal:c.signal});
      if(r.status===401){onExpired();return;}
      if(!r.ok) throw Error();
      const result=await r.json();
      if(result.month!==data.month || !result.sales) throw Error();
      if(!c.signal.aborted){setSales(result.sales);setStatus('idle');}
    } catch { if(!c.signal.aborted)setStatus('failed'); }
  }
  const receiptLeader=(key:'portions'|'cocktails')=>sales && nights.every(n=>sales[n.date])
    ? [...nights].filter(n=>sales[n.date][key]>0).sort((a,b)=>sales[b.date][key]-sales[a.date][key])[0] : undefined;
  const awards=[
    {title:'Bar Champion',label:'SumUp',icon:Wine,winner:rank(nights,'bar')[0],show:(n:Night)=>euro(n.bar)},
    {title:'Big Spenders',label:'SumUp je Gast',icon:Coins,winner:rank(nights,'spend')[0],show:(n:Night)=>euro(n.spend)},
    {title:'Snack King',label:'Portionen · Umsatz',icon:Utensils,winner:receiptLeader('portions'),show:(n:Night)=>sales?.[n.date]?.portions+' × · '+euro(sales?.[n.date]?.snacks)},
    {title:'King of Cocktails',label:'Cocktails & Mocktails',icon:Martini,winner:receiptLeader('cocktails'),show:(n:Night)=>sales?.[n.date]?.cocktails+' ×'},
    {title:'Full House',label:'Gebuchte Gäste',icon:Users,winner:rank(nights,'guests')[0],show:(n:Night)=>String(n.guests)},
    {title:'Most Profitable',label:'Deckungsbeitrag',icon:ChartNoAxesCombined,winner:rank(nights,'margin')[0],show:(n:Night)=>euro(n.margin)},
  ];
  const mix=sales?.[selected?.date];
  const podium=ranked.slice(0,3);
  const rows=selected && [
    ['Ticketpakete',selected.tickets],['Buchungsgebühren',selected.fees],['Vorbestellungen & Extras',selected.addons],
    ['Ticket Tailor gesamt',selected.gross-selected.bar],['SumUp gesamt',selected.bar],['Gesamt brutto',selected.gross],
    ['Ticket Tailor netto · 7 %',selected.netTickets],['SumUp netto · 19 %',selected.netBar],['Gesamt netto',selected.net],
    ['Brutto pro Gast',selected.perGuest],['SumUp pro Gast',selected.spend]
  ] as const;
  const receiptButton = !sales && <button className={s.action} type="button" disabled={status==='busy'} onClick={loadSales}>
    {status==='busy'?'SumUp-Belege werden geladen …':status==='failed'?'Belege erneut laden':'Snacks & Cocktails auswerten'}</button>;
  return <section className={s.shell} aria-label="Jazzkeller Hall of Fame">
    <div className={s.stage}>
      <header><div><span>JAZZKELLER · TOP 5</span><h2>Hall of Fame</h2><p>{monthLabel(data.month)} · {nights.length} {nights.length===1?'Abend':'Abende'}</p></div><Trophy/></header>
      {selected && <>
        <div role="group" aria-label="Rangliste nach" className={s.tabs}>
          {(Object.keys(metrics) as Metric[]).map(k=><button type="button" key={k} aria-pressed={metric===k} onClick={()=>{setMetric(k);setChosen('');}}>{metrics[k]}</button>)}
        </div>
        {!!podium.length && <div className={s.podium}>
          {podium.map((n,i)=><button type="button" className={s.medal} data-rank={i+1} key={n.date}
            aria-label={'Platz '+(i+1)+', '+full(n.date)+', '+n.name+', '+euro(n[metric])} onClick={()=>choose(n.date)}>
            <span className={s.place}>{i+1}</span><b>{full(n.date)}</b>
            <span className={s.name}>{n.name}</span><strong>{euro(n[metric])}</strong>
          </button>)}
        </div>}
        {ranked.slice(3,5).map((n,i)=><button className={s.placeRow} type="button" key={n.date} onClick={()=>choose(n.date)}>
          <b>{i+4}</b><span>{full(n.date)}<small>{n.name}</small></span><strong>{euro(n[metric])}</strong><ChevronRight size={16}/>
        </button>)}
        {metric==='margin' && <p>{ranked.length} von {nights.length} Abenden kalkuliert. Kosten in den Abenddetails ergänzen.</p>}
        <p className={s.note}>Ticket Tailor + SumUp · abgeschlossene Abende ab 03 Uhr im Ranking. Ohne separate Barkasse.</p>
      </>}
      {!selected && <p role="status">{unavailable?'Ticket Tailor oder SumUp ist gerade nicht verfügbar.':'Noch keine vollständig erfassten, abgeschlossenen Abende.'}</p>}
      {!unavailable && (issues || missing.length>0) && <p role="status">Vorläufige Auswahl. {missing.length>0 && 'Ohne vollständigen Abgleich: '+missing.map(date).join(', ')+'. '}{issues && 'Einzelne Buchungen sind ungeklärt.'}</p>}
    </div>
    {selected && <div className={s.body}>
      <details className={s.group} ref={detail}>
        <summary><span>Abenddetails · {full(selected.date)}<small>{selected.name}</small></span><ChevronDown size={18}/></summary>
        <select aria-label="Abend auswählen" value={selected.date} onChange={e=>setChosen(e.target.value)}>
          {nights.map(n=><option key={n.date} value={n.date}>{full(n.date)} · {n.name}</option>)}
        </select>
        <div className={s.row}>Gebuchte Gäste <b>{selected.guests??'–'}</b></div>
        {rows.map(([label,value])=><div key={label} className={s.row} data-total={label.startsWith('Gesamt')}>{label}<b>{euro(value)}</b></div>)}
        <small>Inklusivleistungen stecken bereits im Ticketpreis. Pro Gast zählt die gebuchte Personenzahl laut Ticket Tailor.</small>
        <HourChart night={selected}/>
        <details className={s.group}><summary>SumUp-Artikel <ChevronDown size={18}/></summary>
          {receiptButton}
          {mix ? <><div className={s.row}>Erkannte Getränke <b>{euro(mix.drinks)}</b></div>
            <div className={s.row}>Bar Snacks <b>{euro(mix.snacks)}</b></div>
            <div className={s.row}>Sonstige Artikel <b>{euro(mix.other)}</b></div>
            <div className={s.row}>Cocktails & Mocktails <b>{mix.cocktails} ×</b></div>
          </> : sales && <small>Keine vollständigen Artikeldaten.</small>}
          <small>Bezahlte Verkaufspositionen nach Kategorie, vor Rückerstattungen. Die Artikel werden nicht zum Abendwert addiert.</small>
        </details>
        <details className={s.group}><summary>Kosten kalkulieren <ChevronDown size={18}/></summary>
          <small>Direkte Kosten netto in Euro, bei keinen Kosten 0 eintragen. Nur für diese Ansicht. Monatswechsel, Sperren oder Neuladen löscht die Eingaben.</small>
          {(Object.keys(fields) as (keyof Costs)[]).map(k=>{
            const value=costs[selected.date]?.[k]??'';
            return <label className={s.row} key={k}>{fields[k]}<input inputMode="decimal" autoComplete="off" placeholder="–" value={value}
              aria-invalid={!!value && euroInput(value)===null} onChange={e=>{
                const v=e.target.value;
                setCosts(old=>({...old,[selected.date]:{...old[selected.date],[k]:v}}));
              }}/></label>;
          })}
          <div className={s.row} data-total>Deckungsbeitrag <b>{euro(selected.margin)}</b></div>
          <small>Netto abzüglich aller drei Kostenpositionen, vor Fixkosten.</small>
        </details>
      </details>
      <details className={s.group}><summary>Monthly Awards <ChevronDown size={18}/></summary>
        <div className={s.awards}>
          {awards.map(({title,label,icon:Icon,winner,show},i)=><button type="button" key={title} disabled={!winner} onClick={()=>winner && choose(winner.date)}>
            <Icon size={20}/><b>{title}</b><small>{label}</small>
            <strong>{winner?show(winner):i===5?'Kosten offen':(i===2||i===3)&&!sales?'Belege laden':'–'}</strong>
            {winner && <small>{date(winner.date)} · {winner.name}</small>}
          </button>)}
        </div>
        {receiptButton}
        {sales && nights.some(n=>!sales[n.date]) && <small>Belege unvollständig. Snack- und Cocktailwertung bleiben offen.</small>}
        <small>Jeweils höchster bekannter Wert. Der Deckungsbeitrag berücksichtigt nur kalkulierte Abende. Bei Gleichstand steht das frühere Datum vorn.</small>
      </details>
      <CrewExport nights={nights} sales={sales} load={loadSales} status={status}/>
      <Graphs nights={nights} choose={choose} selected={selected.date}/>
      <Trend data={data} nights={nights} expired={onExpired}/>
    </div>}
  </section>;
}
