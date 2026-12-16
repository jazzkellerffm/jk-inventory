import { packageSize, ticketCategories, ticketCategory } from "./entitlements";

export type PackageMix = { tickets: number; guests: number; singles: number; unknown: number; packages: {size:number;count:number}[] };
export type CategoryPackageMix = PackageMix & {category: ReturnType<typeof ticketCategory>};

export type BookedPackageTicket = {id:string; event_id:string; status:string; description?:string; add_on_id?:string|null; ticket_type_id?:string|null};

// Count every valid issued admission package once, never add-ons or voided tickets.
export function validBookedPackages<T extends BookedPackageTicket>(eventId:string,tickets:readonly T[]): T[] {
  return [...new Map(tickets.filter(t=>t.id && t.event_id===eventId && t.status==="valid" && !t.add_on_id).map(t=>[t.id,t])).values()];
}

export function summarizePackageSizes(tickets: readonly string[]): PackageMix {
  const counts=new Map<number,number>();
  let guests=0,unknown=0;
  for(const label of tickets){
    const size=packageSize(label);
    if(!Number.isSafeInteger(size)||size<=0){unknown++;continue;}
    guests+=size;
    counts.set(size,(counts.get(size)??0)+1);
  }
  return {tickets:tickets.length,guests,singles:counts.get(1)??0,unknown,
    packages:[...counts].sort(([a],[b])=>a-b).map(([size,count])=>({size,count}))};
}

// Each entry is one valid issued ticket/package, not one order, assigned table or guest.
export function serviceTicketSummary(tickets: string[]): CategoryPackageMix[] {
  return ticketCategories.flatMap(category => {
    const entries = tickets.filter(ticket => ticketCategory(ticket) === category);
    return entries.length ? [{category,...summarizePackageSizes(entries)}] : [];
  });
}
