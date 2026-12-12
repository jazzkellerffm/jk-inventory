import { combinedCocktails, cocktailLeader, type Night, type SalesMix } from './hall';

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
    const cocktail= cocktailLeader(sorted,sales);
    if(cocktail) add('cocktails','King of Cocktails','Cocktails & Mocktails',combinedCocktails(sales[cocktail.date])!,cocktail);
    const snack=[...sorted].sort((a,b)=>sales[b.date].portions-sales[a.date].portions)[0];
    const count=sales[snack.date].portions;
    if(count>0)add('portions','Snack King',count===1?'Snack-Portion':'Snack-Portionen',count,snack);
  }
  const guestMode = !awards.length;
  for (const [index,n] of byGuests.slice(0,guestMode?3:1).entries()) {
    add('guests',guestMode?'Platz '+(index+1):'Full House',n.guests===1?'gebuchter Gast':'gebuchte Gäste',n.guests!,n);
  }
  if (!awards.length) return null;
  return {month:sorted[0].date.slice(0,7),through:sorted.at(-1)!.date,count:sorted.length,awards,mode:guestMode?'guests':'awards'};
}

export function paintCrewCard(c:CanvasRenderingContext2D, card:CrewCard, display:string, body:string) {
  const ink='#29463f', muted='#53625a', rule='#cfc3aa';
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
  // Quiet 24-unit outline icons in the same visual language as Staff OS.
  function icon(kind:Kind,x:number,y:number){
    c.save();c.translate(x,y);c.scale(2.5,2.5);c.lineJoin='round';c.lineCap='round';
    if(kind==='cocktails'){
      line('M8 22H16 M12 11V22 M3 3H21L12 13Z','',ink,1.8);
    }else if(kind==='portions'){
      line('M3 2V9C3 10.1 3.9 11 5 11H7C8.1 11 9 10.1 9 9V2 M6 2V22 M21 2V22 M21 2C17.5 4.5 16 7.5 16 11V13H21','',ink,1.8);
    }else{
      line('M16 21V19A4 4 0 0 0 12 15H6A4 4 0 0 0 2 19V21 M22 21V19A4 4 0 0 0 19 15.1 M16 3.1A4 4 0 0 1 16 10.9','',ink,1.8);
      c.beginPath();c.arc(9,7,4,0,Math.PI*2);c.strokeStyle=ink;c.lineWidth=1.8;c.stroke();
    }
    c.restore();
  }
  const bg=c.createLinearGradient(0,0,1080,1350);
  bg.addColorStop(0,'#fff8e9');bg.addColorStop(1,'#f3e9d2');
  rect(0,0,1080,1350,0,bg);
  const title=new Date(card.month+'-01T12:00Z').toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'});
  const d=(date:string)=>new Date(date+'T12:00Z').toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'});
  label('JAZZKELLER FRANKFURT',62,86,32,ink,610);
  label(title,1018,86,32,muted,390,false,true);
  line('M62 122H1018','',rule,2);
  label(card.mode==='awards'?'Crew Awards':'Full House',54,254,116,ink,960);
  label(card.mode==='awards'?'Best of the month':'Die bestbesuchten Abende nach Buchungen',63,318,38,muted,960,false);
  const step=Math.min(365,870/card.awards.length);
  card.awards.forEach((a,i)=>{
    const y=364+(870-step*card.awards.length)/2+i*step;
    const mid=y+(step-20)/2;
    const awardTones={cocktails:'#e9e5ee',portions:'#f8dfcf',guests:'#dfede6'};
    const podiumTones=['#f1e0bd','#e7ebe7','#f6ddcc'];
    rect(58,y,964,step-20,36,card.mode==='awards'?awardTones[a.kind]:podiumTones[i]);
    icon(a.kind,91,mid-96);
    label(a.title,165,mid-50,51,ink,610);
    label(d(a.date),976,mid-52,32,muted,190,false,true);
    label(String(a.count),88,mid+47,96,ink,240);
    const width=c.measureText(String(a.count)).width;
    label(a.unit,108+width,mid+42,35,ink,850-width,false);
    label(a.name,88,mid+99,34,muted,880,false);
  });
  label('JKOS   /   '+card.count+(card.count===1?' Abend':' Abende'),62,1294,31,ink,450);
  label('Stand bis '+d(card.through),1018,1294,30,muted,495,false,true);
}
