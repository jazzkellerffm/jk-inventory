import type { CategoryPackageMix, PackageMix } from '@/lib/staff/service-ticket-summary';

export function PackagePills({mix}:{mix:PackageMix}) {
  if(!mix.tickets)return null;
  return <span className="package-mix-pills" aria-label="Gebuchte Paketgrößen">
    {mix.packages.map(({size,count})=><span className="package-mix-pill" key={size} aria-label={count+(count===1?' Paket für ':' Pakete für ')+size+' '+(size===1?'Gast':'Gäste')}><b>{count} ×</b> {size}er</span>)}
    {mix.unknown>0&&<span className="package-mix-pill package-mix-unknown">{mix.unknown} unklar</span>}
  </span>;
}

export function PackageMixSummary({mix}:{mix:CategoryPackageMix[]}) {
  return <div className="package-mix-summary">
    {mix.length===0 ? <small>Noch keine Pakete gebucht.</small> : mix.map(item=><div className="package-mix-row" key={item.category}>
      <strong>{item.category==='Club Plus'?'Club PLUS':item.category}</strong>
      <PackagePills mix={item}/>
      <small>{item.tickets} {item.tickets===1?'Paket':'Pakete'} · {item.guests}{item.unknown>0?'+':''} {item.guests===1&&!item.unknown?'Gast':'Gäste'}</small>
    </div>)}
  </div>;
}
