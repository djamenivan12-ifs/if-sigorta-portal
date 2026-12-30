// Same read-only v1 contract as the supervised Skyline client. The target is
// fixed, no redirect is accepted and no website cookie or bypass key is used.
import { pathToFileURL } from "node:url";

const url = "https://if-sigorta-api-preview.djamenivan12.workers.dev/api/if-auto/worker/status";
const keys = ["protocol","mode","stagingDatabaseConnected","enabled","workerReady","revision",
  "queuedJobCount","canClaim","canPurchase","canUpload"].sort().join(",");
const blocked = reason => ({status:"blocked", reason, canClaim:false, canPurchase:false, canUpload:false});

export async function probeIfAutoPreview(secret, fetcher=fetch) {
  if (typeof secret !== "string" || !/^[a-f0-9]{64}$/.test(secret)) return blocked("configuration_missing");
  try {
    const result = await fetcher(url,{
      method:"GET", headers:{authorization:"Bearer "+secret, accept:"application/json"},
      cache:"no-store", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(8000),
    });
    if (result.status!==200 || result.redirected || !result.body ||
        !/^application\/json\b/i.test(result.headers.get("content-type") ?? "")) return blocked("status_unavailable");
    const reader = result.body.getReader();
    const bytes = new Uint8Array(4096);
    let length = 0;
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (length+value.length>bytes.length) {
        await reader.cancel();
        return blocked("invalid_status");
      }
      bytes.set(value,length);
      length+=value.length;
    }
    const data = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,length)));
    if (!data || typeof data!=="object" || Array.isArray(data) || Object.keys(data).sort().join(",")!==keys ||
        data.protocol!=="if-auto-preview-v1" || data.mode!=="staging_status_only" || data.stagingDatabaseConnected!==true ||
        typeof data.enabled!=="boolean" || typeof data.workerReady!=="boolean" ||
        !Number.isSafeInteger(data.revision) || data.revision<0 ||
        !Number.isSafeInteger(data.queuedJobCount) || data.queuedJobCount<0 ||
        (data.queuedJobCount>0 && (!data.enabled || !data.workerReady)) ||
        data.canClaim!==false || data.canPurchase!==false || data.canUpload!==false) return blocked("invalid_status");
    return {status:"connected_staging_status_only",...data,
      queueState:data.queuedJobCount===0?"empty":data.queuedJobCount===1?"one_queued_job":"multiple_queued_jobs"};
  } catch { return blocked("status_unconfirmed"); }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv.length!==3 || process.argv[2]!=="--remote-preview") throw Error("Expected --remote-preview");
  const result = await probeIfAutoPreview(process.env.IF_AUTO_PREVIEW_STATUS_SECRET);
  console.log(JSON.stringify(result));
  if (result.status==="blocked") process.exitCode=1;
}
