// JKOS Cocktail Product Mapping — authoritative counting rules, not a price catalogue.
// Exact names/IDs only. Similar recipes and marketing variants are NOT aliases.
export type CocktailProduct = {id:string;name:string;multiplier:number};
export type CocktailCount = {id:string;name:string;quantity:number};
export type CombinedCocktailCount = CocktailCount & {sumup:number;included:number};
const menu = [
  ["basil-bliss","Basil Bliss"],["purple-rain","Purple Rain"],["basil-gintonic","Basil infused Gin Tonic"],
  ["ginger-highball","Ginger Highball"],["imperial-aviation","Imperial Aviation"],["frankfurt-sour","Frankfurt Sour"],
  ["goldstein-mule","Goldstein Mule"],["the-artist","The Artist"],["the-muse","The Muse"],["purple-negroni","Purple Negroni"],
  ["pina-margarita","Piña Margarita"],["velvet-martini","Velvet Martini"],["caipirinha","OG Caipirinha"],
  ["coco-colada","Coco Colada"],["espresso-martini","Espresso Martini"],["margarita","Classic Margarita"],
  ["negroni","Classic Negroni"],["pisco-sour","Pisco Sour"],["whiskey-sour","Whiskey Sour"],["siberian-sour","Siberian Sour"],
  ["cuban-iced-tea","Cuban Iced Tea"],["aperol-spritz","Aperol Spritz"],["paloma","Paloma"],
  ["purple-no-rain","Purple No Rain"],["crafted-lemonade","Crafted Lemonade"],["dubai-mule","Dubai Mule"],
  ["the-artist-non-alc","The Artist non-alc"],["free-jazzy-fizz","Free Jazzy Fizz"],["iced-tea","Iced Tea"],
] as const;
const key=(name:string)=>name.normalize("NFC").trim().toLocaleLowerCase("de")
  .replace(/[–—]/g,"-").replace(/\s*-\s*/g,"-").replace(/\s+/g," ").replace(/^(\d+)\s*[x×]\s*/,"$1 x ");
const byId=new Map<string,CocktailProduct>(menu.map(([id,name])=>[id,{id,name,multiplier:1}]));
const byName=new Map<string,CocktailProduct>();
for(const product of byId.values()){
  byName.set(key(product.name),product);
  // Known catalogue category prefix is presentation only, not a recipe variant.
  byName.set(key("Classics - "+product.name),product);
}
function alias(name:string,id:string,multiplier=1){
  const product=byId.get(id);
  if(!product)throw Error("Unknown cocktail mapping");
  byName.set(key(name),{...product,multiplier});
}
// Confirmed naming/order variants; only explicitly identified offers expand to glasses.
alias("Margarita Classic","margarita");
alias("2 x Margarita Classic","margarita",2);
alias("2 x Margarita Classics","margarita",2);
alias("2 x Classic Margarita","margarita",2);
alias("Classics - Margarita Classic","margarita");
alias("Pina Margarita","pina-margarita");
alias("Whisky Sour","whiskey-sour");
alias("Whiskey Sour Zweier-Set","whiskey-sour",2);
// Distinct SumUp recipes must not inherit the standard recipe's ID.
for(const [id,name] of [["new-york-whiskey-sour","New York Whiskey Sour"],["canadian-whiskey-sour","Canadian Whiskey Sour"],["mexican-espresso-martini","Mexican Espresso Martini"]]){
  const product={id:"sumup:"+id,name,multiplier:1};
  byName.set(key(name),product);
  byName.set(key("Classics - "+name),product);
}
export function sumupCocktail(name:string):CocktailProduct {
  return byName.get(key(name))??{id:"sumup:"+key(name),name:name.trim(),multiplier:1};
}
export function includedCocktail(id:string,name:string):CocktailProduct|undefined {
  // Included menu IDs are authoritative; an unknown ID cannot be rescued by fuzzy matching.
  if(id)return byId.get(id);
  const known=byName.get(key(name));
  return known&&byId.has(known.id)&&known.multiplier===1?known:undefined;
}
export function isCocktailCategory(categories:readonly string[]|undefined) {
  return !!categories?.some(name=>/^(cocktails|mocktails)$/i.test(name.trim()));
}
export function addCocktail(totals:Map<string,CocktailCount>,product:CocktailProduct,quantity:number) {
  const count=quantity*product.multiplier;
  if(!Number.isSafeInteger(count)||count<=0)throw Error("Invalid cocktail quantity");
  const existing=totals.get(product.id);
  if(existing)existing.quantity+=count;else totals.set(product.id,{id:product.id,name:product.name,quantity:count});
}
export function sortedCocktails<T extends CocktailCount>(rows:Iterable<T>):T[] {
  return [...rows].sort((a,b)=>b.quantity-a.quantity||a.name.localeCompare(b.name,"de")||a.id.localeCompare(b.id));
}
export function mergeCocktails(sumup:readonly CocktailCount[],included:readonly CocktailCount[]):CombinedCocktailCount[] {
  const totals=new Map<string,CombinedCocktailCount>();
  for(const [source,rows] of [["sumup",sumup],["included",included]] as const)for(const row of rows){
    if(!row.id||!Number.isSafeInteger(row.quantity)||row.quantity<=0)throw Error("Invalid cocktail count");
    const entry=totals.get(row.id)??{id:row.id,name:row.name,quantity:0,sumup:0,included:0};
    entry[source]+=row.quantity;entry.quantity+=row.quantity;totals.set(row.id,entry);
  }
  return sortedCocktails(totals.values());
}
