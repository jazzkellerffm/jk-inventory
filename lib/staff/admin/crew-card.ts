import type { Night, SalesMix } from './hall';

type Kind = 'cocktails' | 'portions' | 'guests';
type Award = { kind: Kind; title: string; unit: string; count: number; date: string; name: string };
export type CrewCard = { month: string; through: string; count: number; awards: Award[]; mode: 'awards'|'guests' };

// Project only the fields intended for the team. No amounts, order data or costs.
export function crewCard(nights: Pick<Night,'date'|'name'|'guests'>[], sales: SalesMix | undefined, guestsOnly=false): CrewCard | null {
  const sorted = [...nights].sort((a,b)=>a.date.localeCompare(b.date));
  if (!sorted.length) return null;
  const awards: Award[] = [];
  const byGuests = sorted.filter(n=>n.guests && n.guests>0).sort((a,b)=>b.guests! - a.guests!);
  function add(kind:Kind,title:string,unit:string,count:number,n:typeof sorted[number]) {
    const name = n.name.replace(/\s+/g,' ').trim();
    awards.push({kind,title,unit,count,date:n.date,name:/[€$£]|\bEUR\b/i.test(name)?'Jazzkeller Frankfurt':name});
  }
  if (!guestsOnly && sales && sorted.every(n=>sales[n.date])) {
    for (const kind of ['cocktails','portions'] as const) {
      const n = [...sorted].sort((a,b)=>sales[b.date][kind]-sales[a.date][kind])[0];
      const count = sales[n.date][kind];
      if (count > 0) add(kind, kind==='cocktails'?'King of Cocktails':'Snack King',
        kind==='cocktails'?'Cocktails & Mocktails':count===1?'Snack-Portion':'Snack-Portionen', count, n);
    }
  }
  const guestMode = !awards.length;
  for (const [index,n] of byGuests.slice(0,guestMode?3:1).entries()) {
    add('guests',guestMode?'Platz '+(index+1):'Full House',n.guests===1?'gebuchter Gast':'gebuchte Gäste',n.guests!,n);
  }
  if (!awards.length) return null;
  return {month:sorted[0].date.slice(0,7),through:sorted.at(-1)!.date,count:sorted.length,awards,mode:guestMode?'guests':'awards'};
}

export function paintCrewCard(c:CanvasRenderingContext2D, card:CrewCard, display:string, body:string) {
  const paper='#fff9e9', ink='#12352d', gold='#f5d992';
  function rect(x:number,y:number,w:number,h:number,r:number,fill:string|CanvasGradient) {
    c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  }
  function line(path:string,fill:string,stroke='',width=5) {
    const p=new Path2D(path);
    if(fill){c.fillStyle=fill;c.fill(p);}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p);}
  }
  function label(value:string,x:number,y:number,size:number,color:string,max:number,heavy=true,right=false) {
    c.textAlign=right?'right':'left';c.fillStyle=color;
    const set=()=>{c.font=(heavy?'700 ':'400 ')+size+'px '+(heavy?display:body);};
    set();
    while(c.measureText(value).width>max && size>30){size--;set();}
    const chars=Array.from(value);
    while(chars.length && c.measureText(value).width>max){chars.pop();value=chars.join('').trimEnd()+'…';}
    c.fillText(value,x,y);
  }
  function spark(x:number,y:number,size:number,color:string){
    c.save();c.translate(x,y);c.scale(size/20,size/20);
    line('M0 -20 Q2 -2 17 0 Q2 2 0 20 Q-2 2 -17 0 Q-2 -2 0 -20',color);c.restore();
  }
  function icon(kind:Kind,x:number,y:number){
    c.save();c.translate(x,y);c.lineJoin='round';c.lineCap='round';
    rect(-81,-81,162,162,81,ink);
    if(kind==='cocktails'){
      line('M-42 -23 L42 -23 L0 16 Z M0 16 V47 M-24 47 H24','',paper,6);
      line('M-30 -15 H30 L0 11Z',gold);
      line('M-5 0 L33 -49','',gold,4);
      rect(7,-39,23,20,10,'#b9d490');rect(14,-35,9,9,5,'#c96137');
      spark(-29,-42,10,paper);
    }else if(kind==='portions'){
      line('M-45 0 L-29 -40 L2 -12 L13 -47 L44 -5 Z',gold,paper,4);
      line('M-14 -7 L-4 -29 L22 -2 Z','#de905c',paper,3);
      line('M-49 -2 H49 Q41 32 19 34 H-19 Q-41 32 -49 -2Z',paper);
      line('M-18 42 H18','',gold,6);
    }else{
      for(const dx of [-28,28]){rect(dx-15,-31,30,30,15,gold);rect(dx-23,5,46,29,14,gold);}
      rect(-24,-49,48,48,24,ink);rect(-18,-43,36,36,18,paper);
      rect(-33,-2,66,50,24,ink);rect(-27,4,54,39,19,paper);
    }
    c.restore();
  }
  const bg=c.createLinearGradient(0,0,1080,1350);
  bg.addColorStop(0,'#1d493d');bg.addColorStop(1,'#09251f');
  rect(0,0,1080,1350,0,bg);
  const title=new Date(card.month+'-01T12:00Z').toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'});
  const d=(date:string)=>new Date(date+'T12:00Z').toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
  label('JAZZKELLER FRANKFURT',62,86,32,gold,610);
  label(title,1018,86,32,paper,390,false,true);
  line('M62 122H1018','',gold,2);
  label(card.mode==='awards'?'Crew Awards':'Full House',54,254,128,paper,817);
  spark(959,205,51,gold);spark(1004,164,18,paper);spark(910,246,14,gold);
  label(card.mode==='awards'?'Best of the month':'Die bestbesuchten Abende nach Buchungen',63,318,38,gold,960,false);
  const step=Math.min(365,870/card.awards.length);
  card.awards.forEach((a,i)=>{
    const y=364+(870-step*card.awards.length)/2+i*step;
    const mid=y+(step-20)/2;
    const fill=c.createLinearGradient(58,y,1022,y+250);
    const tones=[['#edbf6d','#fff0bc','#ecc47c'],['#cfdbd6','#f4f4e9','#d9e3da'],['#e9996d','#ffdbc0','#f0af84']][i];
    tones.forEach((color,j)=>fill.addColorStop(j*.5,color));
    rect(58,y,964,step-20,42,fill);
    icon(a.kind,184,mid);
    label(a.title,303,mid-52,51,ink,490);
    label(d(a.date),976,mid-54,32,ink,180,false,true);
    label(String(a.count),301,mid+45,96,ink,230);
    const width=c.measureText(String(a.count)).width;
    label(a.unit,321+width,mid+40,35,ink,650-width,false);
    label(a.name,304,mid+99,34,ink,670,false);
  });
  label('JKOS   /   '+card.count+(card.count===1?' Abend':' Abende'),62,1294,31,gold,450);
  label('Stand bis '+d(card.through),1018,1294,30,paper,495,false,true);
}
