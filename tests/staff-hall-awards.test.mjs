import test from 'node:test';
import assert from 'node:assert/strict';
import {isIncludedCocktail,readIncludedCocktailNights,readIncludedCocktailRange} from '../lib/staff/included-bestsellers.ts';
import {buildHall,rank,combinedCocktails,cocktailLeader} from '../lib/staff/admin/hall.ts';
import {measureSale} from '../lib/staff/admin/hall-sales.ts';
import {crewCard} from '../lib/staff/admin/crew-card.ts';

test('Included classifier counts actual cocktail/mocktail IDs and recognized historical names, not beer or wine',()=>{
 for(const id of ['pina-margarita','purple-no-rain','crafted-lemonade','basil-gintonic'])assert.equal(isIncludedCocktail(id,''),true,id);
 for(const id of ['birra-moretti','1664-blanc','1884-blanc','tegernseer-hell','lugana','primitivo','sauvignon-blanc','new-unknown'])assert.equal(isIncludedCocktail(id,'Other'),false,id);
 assert.equal(isIncludedCocktail('','Piña Margarita'),true);
 assert.equal(isIncludedCocktail('','Classic Negroni'),true);
 assert.equal(isIncludedCocktail('','Mineralwasser'),false);
});
test('Included orders are grouped by Berlin service date and quantity, excluding non-cocktails',async t=>{
 const oldUrl=process.env.INCLUDED_DRINKS_SUPABASE_URL,oldKey=process.env.INCLUDED_DRINKS_PUBLISHABLE_KEY;
 process.env.INCLUDED_DRINKS_SUPABASE_URL='https://example.invalid';
 process.env.INCLUDED_DRINKS_PUBLISHABLE_KEY='test';
 t.after(()=>{if(oldUrl===undefined)delete process.env.INCLUDED_DRINKS_SUPABASE_URL;else process.env.INCLUDED_DRINKS_SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.INCLUDED_DRINKS_PUBLISHABLE_KEY;else process.env.INCLUDED_DRINKS_PUBLISHABLE_KEY=oldKey;});
 const rows=[
  {id:'a',status:'served',created_at:'2026-12-03T01:59:59Z',items:[{drinkId:'purple-no-rain',quantity:2},{drinkId:'lugana',quantity:2}]},
  {id:'b',status:'open',created_at:'2026-12-03T02:00:00Z',items:[{drinkId:'caipirinha',quantity:3},{drinkId:'birra-moretti',quantity:1}]}
 ];
 t.mock.method(globalThis,'fetch',async input=>{const url=new URL(String(input));assert.equal(url.searchParams.get('status'),'in.(open,served)');assert.equal(url.searchParams.get('select'),'id,status,created_at,items');return Response.json(rows);});
 const start=Date.parse('2026-12-02T02:00Z'),end=Date.parse('2026-12-04T02:00Z');
 assert.deepEqual(await readIncludedCocktailNights(start,end),{'2026-12-02':2,'2026-12-03':3});
 assert.equal(await readIncludedCocktailRange(start,end),5);
 rows[1].items[0].quantity=0;
 await assert.rejects(readIncludedCocktailNights(start,end),/Incomplete Included Drinks item/);
});
test('SumUp counts cocktail and mocktail categories, not free amounts or unrelated products',()=>{
 const line=(name,quantity,category,type='CATALOG')=>({type,name,quantity,categories:category?[{name:category}]:[],price:{total_gross_amount_final:1000}});
 const sale={id:'sale',currency:{code:'EUR',scale:2},items:[line('Dream',2,'Cocktails'),line('Purple No Rain',3,'Mocktails'),line('Beer',4,'Beer'),line('free amount',1,'Cocktails','CUSTOM'),line('Drinks',1,'Cocktails')]};
 const mix=measureSale(sale);
 assert.equal(mix.cocktails,5);assert.equal(mix.cocktailsComplete,true);
 sale.items.push(line('Uncategorized',1,null));
 assert.equal(measureSale(sale).cocktailsComplete,false);
});
const mix=(paid,included,extra={})=>({cocktails:paid,includedCocktails:included,cocktailsComplete:true,snacks:5000,portions:8,drinks:9900,other:0,...extra});
const nights=[{date:'2026-12-02',name:'Jam Session',guests:50,gross:123456},{date:'2026-12-05',name:'Weekend',guests:60,gross:234567}];
test('combined quantity can change the winning night; Crew PNG agrees with monthly award',()=>{
 const sales={'2026-12-02':mix(53,5),'2026-12-05':mix(42,32)};
 assert.equal(combinedCocktails(sales['2026-12-02']),58);
 assert.equal(cocktailLeader(nights,sales).date,'2026-12-05');
 const card=crewCard(nights,sales);
 const winner=card.awards.find(a=>a.kind==='cocktails');
 assert.equal(winner.count,74);assert.equal(winner.date,'2026-12-05');
 assert.equal(JSON.stringify(card).includes('123456'),false);
 assert.equal(JSON.stringify(card).includes('234567'),false);
 assert.equal(JSON.stringify(card).includes('snacks'),false);
});
test('unavailable source withholds cocktail award without suppressing valid snack or guest awards',()=>{
 const sales={'2026-12-02':mix(53,null),'2026-12-05':mix(42,32)};
 assert.equal(combinedCocktails(sales['2026-12-02']),null);
 assert.equal(cocktailLeader(nights,sales),undefined);
 assert.deepEqual(crewCard(nights,sales).awards.map(a=>a.kind),['portions','guests']);
 assert.equal(combinedCocktails(mix(5,0)),5);
 assert.equal(combinedCocktails(mix(5,2,{cocktailsComplete:false})),null);
});

test('Box Office ranks event ticket value including booking fees and extras, never SumUp or extra Included value',()=>{
 const night=(date,ticketCents,feeCents,addonCents)=>({id:date,date,name:date,guests:40,ticketCents,feeCents,addonCents,includedCents:30000,uncertain:false});
 const data={month:'2026-12',asOf:Date.parse('2026-12-12T12:00Z'),ticket:{eventIssues:0,nights:[
  night('2026-12-02',180000,15000,5000),
  night('2026-12-05',190000,5000,0),
  night('2026-12-06',185000,10000,5000),
  {...night('2026-12-09',300000,0,0),uncertain:true},
 ]},bar:{paymentIssues:0,nights:{'2026-12-02':40000,'2026-12-05':170000,'2026-12-06':50000,'2026-12-09':10000}}};
 const {nights}=buildHall(data);
 assert.equal(rank(nights,'ticketGross')[0].date,'2026-12-02');
 assert.equal(rank(nights,'ticketGross')[0].ticketGross,200000);
 assert.equal(rank(nights,'gross')[0].date,'2026-12-05');
 assert.equal(nights.some(n=>n.date==='2026-12-09'),false);
});


test('confirmed product aliases are exact, double offers count twice, and distinct recipes stay separate',async()=>{
 const {sumupCocktail,includedCocktail,mergeCocktails}=await import('../lib/staff/cocktail-products.ts');
 assert.equal(sumupCocktail('2 x Margarita Classic').multiplier,2);
 assert.equal(sumupCocktail('2 × Margarita Classic').id,includedCocktail('margarita','Classic Margarita').id);
 assert.equal(sumupCocktail('Classics – Whiskey Sour').id,includedCocktail('whiskey-sour','Whiskey Sour').id);
 assert.notEqual(sumupCocktail('New York Whiskey Sour').id,sumupCocktail('Whiskey Sour').id);
 assert.notEqual(sumupCocktail('Mexican Espresso Martini').id,sumupCocktail('Espresso Martini').id);
 assert.notEqual(sumupCocktail('Canadian Whiskey Sour').id,sumupCocktail('Whiskey Sour').id);
 assert.equal(sumupCocktail('2 x Mystery Cocktail').multiplier,1);
 assert.equal(includedCocktail('new-unknown','Espresso Martini'),undefined);
 const result=measureSale({id:'margarita-offer',currency:{code:'EUR',scale:2},items:[
  {type:'CATALOG',name:'2 x Margarita Classic',quantity:3,categories:[{name:'Cocktails'}],price:{total_gross_amount_final:6000}},
 ]});
 assert.equal(result.cocktails,6);
 assert.equal(result.drinks,6000,'no duplicate revenue');
 assert.deepEqual(mergeCocktails([{id:'margarita',name:'Classic Margarita',quantity:6}],[{id:'margarita',name:'Classic Margarita',quantity:2}]),[{id:'margarita',name:'Classic Margarita',quantity:8,sumup:6,included:2}]);
});
