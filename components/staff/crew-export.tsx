'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Share2 } from 'lucide-react';
import { crewCard, paintCrewCard, type CrewCard } from '@/lib/staff/admin/crew-card';
import { combinedCocktails, type Night, type SalesMix } from '@/lib/staff/admin/hall';
import s from './hall-of-fame.module.css';

function Preview({card}:{card:CrewCard}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [image,setImage]=useState<{file:File;url:string;share:boolean}>();
  const [error,setError]=useState('');
  useEffect(()=>{
    let disposed=false,url='';
    async function paint() {
      const canvas=ref.current!;
      const ctx=canvas.getContext('2d');
      if(!ctx)throw Error();
      const style=getComputedStyle(canvas);
      const display=style.getPropertyValue('--staff-display').trim() || 'sans-serif';
      const body=style.getPropertyValue('--font-poly').trim() || 'sans-serif';
      await Promise.allSettled([document.fonts.load('700 48px '+display),document.fonts.load('400 34px '+body)]);
      if(disposed)return;
      paintCrewCard(ctx,card,display,body);
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error()),'image/png'));
      if(disposed)return;
      const file=new File([blob],'Jazzkeller-'+(card.mode==='awards'?'Crew-Awards':'Full-House')+'-'+card.month+'.png',{type:'image/png'});
      url=URL.createObjectURL(file);
      setImage({file,url,share:!!navigator.canShare?.({files:[file]})});
    }
    void paint().catch(()=>{if(!disposed)setError('PNG konnte nicht erstellt werden. Bitte erneut öffnen.');});
    return ()=>{disposed=true;if(url)URL.revokeObjectURL(url);};
  },[card]);
  async function share() {
    if(!image)return;
    try{await navigator.share({files:[image.file]});}
    catch(e){if(!(e instanceof Error && e.name==='AbortError'))setError('Bitte die PNG speichern und in WhatsApp auswählen.');}
  }
  return <div className={s.preview}>
    <canvas ref={ref} width={1080} height={1350} aria-label="Vorschau der Crew-Karte">
      {card.awards.map(a=>a.title+' · '+a.count+' '+a.unit+' · '+a.name).join(' / ')}
    </canvas>
    {image && <div>
      {image.share && <button className={s.action} type="button" onClick={share}><Share2 size={17}/>Teilen</button>}
      <a className={s.action} download={image.file.name} href={image.url}><Download size={17}/>PNG speichern</a>
    </div>}
    {error && <small role="status">{error}</small>}
  </div>;
}

export function CrewExport({nights,sales,load,status}:{nights:Night[];sales?:SalesMix;load:()=>void;status:string}) {
  const [open,setOpen]=useState(false);
  const [guests,setGuests]=useState(false);
  const card=crewCard(nights,sales,guests);
  const ready=guests || !!sales;
  return <details className={s.group} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span>Crew-Karte · PNG<small>Für WhatsApp · ohne Finanzdaten</small></span><ChevronDown size={18}/></summary>
    {open && <>
      <div className={'service-switch '+s.options}>
        <button type="button" aria-pressed={!guests} onClick={()=>setGuests(false)}>Crew Awards</button>
        <button type="button" aria-pressed={guests} onClick={()=>setGuests(true)}>Full House</button>
      </div>
      <small>{guests?'Die drei stärksten Abende nach gebuchten Gästen.':'Cocktails & Mocktails aus SumUp und Included Drinks, Snack-Portionen aus SumUp sowie gebuchte Gäste. Gewertet wird die höchste Stückzahl pro Abend.'}</small>
      {!ready && <button type="button" className={s.textAction} disabled={status==='busy'} aria-busy={status==='busy'} onClick={load}>
        {status==='busy'?'Wird erstellt …':status==='failed'?'Erneut erstellen':'Crew Awards erstellen'}</button>}
      {status==='failed' && !guests && <small>Artikeldaten nicht verfügbar. Full House ist weiterhin verfügbar.</small>}
      {ready && !guests && sales && nights.some(n=>combinedCocktails(sales[n.date])===null) && <small>Cocktailwertung noch nicht vollständig. <button className={s.textAction} type="button" disabled={status==='busy'} aria-busy={status==='busy'} onClick={load}>{status==='busy'?'Lädt …':'Erneut laden'}</button></small>}
      {ready && !guests && card?.mode==='guests' && <small>Keine vollständige Artikelwertung möglich. Hier ist die Gästeübersicht.</small>}
      {ready && (card?<Preview key={JSON.stringify(card)} card={card}/>:<small>Keine auswertbaren Zahlen für die Karte.</small>)}
    </>}
  </details>;
}
