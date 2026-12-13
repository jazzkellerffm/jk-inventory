import "server-only";
import { readBestsellers } from "./sumup";
import { readIncludedRanking } from "./included-bestsellers";
import { mergeCocktails, type CocktailCount } from "./cocktail-products";
import type { BestsellerPeriod } from "./bestseller-period";
import type { BestsellerFeed } from "./types";

export async function readCombinedCocktails(merchant:string,token:string,period:BestsellerPeriod):Promise<BestsellerFeed>{
  const paid=await readBestsellers(merchant,token,period,"cocktails");
  // Use the same exact snapshot cutoff for both providers, including cached reads.
  const included=await readIncludedRanking(period,Date.parse(paid.asOf));
  const incomplete=paid.incomplete+included.incomplete;
  if(incomplete||typeof paid.totalQuantity!=="number")return {products:[],incomplete:incomplete||1,asOf:paid.asOf,excluded:paid.excluded};
  const rows:CocktailCount[]=paid.products.map(p=>{
    if(!p.id)throw Error("Missing cocktail mapping");
    return {id:p.id,name:p.name,quantity:p.quantity};
  });
  const products=mergeCocktails(rows,included.cocktailProducts);
  const totalQuantity=paid.totalQuantity+included.cocktailTotal;
  if(products.reduce((sum,p)=>sum+p.quantity,0)!==totalQuantity)throw Error("Cocktail totals do not reconcile");
  return {products:products.slice(0,10),totalQuantity,sumupTotal:paid.totalQuantity,includedTotal:included.cocktailTotal,incomplete:0,excluded:paid.excluded,asOf:paid.asOf};
}
