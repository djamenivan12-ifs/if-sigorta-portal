import test from "node:test";
import assert from "node:assert/strict";
import { gridPath, parsePriceGrid, readPublicGrid } from "../public/price-grids.js";

const row={minimum_age:"0",maximum_age:"20",one_year_price_minor:"11,04",two_year_price_minor:"20.9",is_active:true};
test("the partner selector cannot silently switch to all partners",()=>{
  assert.equal(gridPath("all"),"/api/admin/pricing/partner-grids");
  assert.equal(gridPath("partner:all"),"/api/admin/pricing/partner-grids?partnerId=all");
  for(const invalid of ["","partner:","partner:wrong?id=1","company","ALL"])assert.throws(()=>gridPath(invalid));
});
test("the price editor parses decimal lira exactly and rejects duplicate or overlapping ranges",()=>{
  assert.deepEqual(parsePriceGrid([row]).rows,[{minimum_age:0,maximum_age:20,one_year_price_minor:1104,two_year_price_minor:2090,is_active:1}]);
  for(const price of ["1.555","1e3","0","-4",""])assert.equal(parsePriceGrid([{...row,one_year_price_minor:price}]).error,"price");
  assert.equal(parsePriceGrid([row,row]).error,"duplicate");
  const overlap={...row,minimum_age:"20",maximum_age:"79"};
  assert.equal(parsePriceGrid([row,overlap]).error,"overlap");
  assert.equal(parsePriceGrid([row,{...overlap,is_active:false}]).rows.length,2);
  assert.equal(parsePriceGrid([{...row,maximum_age:"121"}]).error,"ages");
});
test("copying a public price grid rejects oversized and incomplete responses",async()=>{
  assert.deepEqual(await readPublicGrid(async()=>({rows:[row],hasMore:false})),[row]);
  await assert.rejects(readPublicGrid(async()=>({rows:[],hasMore:true})),/incomplete/);
  await assert.rejects(readPublicGrid(async()=>({rows:Array(201).fill(row),hasMore:false})),/size/);
});
