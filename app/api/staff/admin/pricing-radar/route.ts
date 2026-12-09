import { hasAdminSession } from '@/lib/staff/admin/session';
import { readPricingRadar } from '@/lib/staff/admin/pricing-radar';
export const dynamic='force-dynamic';
export const maxDuration=120;
export async function GET(){
 const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
 try{
  if(!await hasAdminSession())return Response.json({}, {status:401,headers});
  const data=await readPricingRadar();
  if(!await hasAdminSession())return Response.json({}, {status:401,headers});
  return Response.json(data,{headers});
 }catch{return Response.json({error:'Pricing Radar derzeit nicht verfügbar.'},{status:503,headers});}
}
