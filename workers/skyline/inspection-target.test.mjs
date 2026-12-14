import test from "node:test";
import assert from "node:assert/strict";
import { isFormUrl,classifyPages } from "./inspection-target.mjs";
test("manual inspection identifies only the exact Skyline form origin and path",()=>{
 const url="https://skylinegroupsigorta.com/app/ysSatinAlma";
 assert.equal(isFormUrl(url),true);
 assert.equal(isFormUrl(url+"/"),true);
 assert.equal(isFormUrl(url+"?test=1"),true);
 assert.equal(isFormUrl(url+"~2"),true);
 assert.equal(isFormUrl("https://example.invalid/app/ysSatinAlma"),false);
 assert.equal(isFormUrl(url+"/other"),false);
 assert.equal(classifyPages(["https://skylinegroupsigorta.com/login",url]),"form_ready");
 assert.equal(classifyPages([url,url]),"multiple_forms");
 assert.equal(classifyPages(["https://skylinegroupsigorta.com/login"]),"skyline_form_not_open");
 assert.equal(classifyPages(["about:blank"]),"skyline_origin_not_found");
});
