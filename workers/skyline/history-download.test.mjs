import test from "node:test";
import assert from "node:assert/strict";
import {hasPdfEnvelope} from "./history-download.mjs";
test("PDF envelope accepts header and end marker only; not full validation",()=>{
 assert(hasPdfEnvelope(Buffer.from("%PDF-1.7\nsynthetic fixture\n%%EOF\n")));
 assert(!hasPdfEnvelope(Buffer.from("%PDF-1.7\nmissing EOF")));
 assert(!hasPdfEnvelope(Buffer.from("<html>not a PDF</html>")));
 assert(!hasPdfEnvelope(Buffer.from("%PDF-1.7\n%%EOF\ntrailing data")));
 assert(!hasPdfEnvelope(Buffer.alloc(10*1024*1024+1)));
});
