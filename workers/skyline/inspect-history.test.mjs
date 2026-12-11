import test from "node:test";
import assert from "node:assert/strict";
import {isHistoryUrl} from "./inspect-history.mjs";
test("only observed policy history route is permitted",()=>{
 assert(isHistoryUrl("https://skylinegroupsigorta.com/app/policeIslemleri"));
 assert(isHistoryUrl("https://skylinegroupsigorta.com/app/policeIslemleri/"));
 for(const u of ["https://other.example/app/policeIslemleri","https://skylinegroupsigorta.com/","https://skylinegroupsigorta.com/app/ysSatinAlma"])assert(!isHistoryUrl(u));
});
