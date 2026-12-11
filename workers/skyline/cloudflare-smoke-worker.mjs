// Isolated Cloudflare smoke test. No client data, provider traffic or purchase.
const FORM_SCRIPT = `async ({ page }) => {
  await page.setDefaultTimeout(5000);
  await page.setContent('<!doctype html><meta charset="utf-8"><label for="doc">Document fictif</label><input id="doc"><label for="years">Duree</label><select id="years"><option value="1">1</option><option value="2">2</option></select><button id="prepare" type="button">Preparer</button><output id="result"></output><script>document.querySelector("#prepare").onclick=()=>{document.querySelector("#result").textContent=document.querySelector("#doc").value+" / "+document.querySelector("#years").value;};</script>');
  await page.locator("#doc").fill("IF-AUTO-SYNTHETIC");
  await page.locator("#years").selectOption("2");
  await page.locator("#prepare").click();
  if (await page.locator("#result").textContent() !== "IF-AUTO-SYNTHETIC / 2") throw new Error("fixture_mismatch");
  return {formFilled:true, optionSelected:true, clickVerified:true};
}`;
function json(body,status=200){
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
}
async function handle(request,env){
  if(!env.TEST_TOKEN || request.headers.get("Authorization") !== "Bearer "+env.TEST_TOKEN) return json({error:"unauthorized"},401);
  const path=new URL(request.url).pathname;
  if(request.method!=="POST") return json({error:"method_not_allowed"},405);
  if(path!=="/smoke" && path!=="/pdf") return json({error:"not_found"},404);
  if(!env.BROWSER) return json({error:"browser_binding_missing"},503);
  if(path==="/pdf"){
    try {
      const response=await env.BROWSER.quickAction("pdf",{html:"<!doctype html><meta charset=utf-8><h1>IF AUTO - DOCUMENT FICTIF</h1><p>Test technique uniquement. Aucune assurance emise.</p>"});
      if(!response.ok) return json({error:"pdf_service_failed"},response.status===429?429:502);
      const bytes=new Uint8Array(await response.arrayBuffer());
      const decoder=new TextDecoder();
      if(bytes.length<16 || bytes.length>1024*1024 || !/^%PDF-\d\.\d/.test(decoder.decode(bytes.slice(0,16))) || !/%%EOF[\t\r\n ]*$/.test(decoder.decode(bytes.slice(-1024)))) return json({error:"invalid_pdf"},502);
      return new Response(bytes,{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=if-auto-synthetic.pdf","Cache-Control":"no-store"}});
    } catch {return json({error:"pdf_test_failed"},502);}
  }
  let sessionId=null, result, cleanupFailed=false;
  try {
    const response=await env.BROWSER.script(FORM_SCRIPT,{library:"playwright",timeout:15000,keepAlive:10000,recording:false});
    sessionId=response.headers.get("cf-browser-session-id");
    if(!response.ok) result=json({error:"browser_script_failed"},response.status===429?429:502);
    else {
      const body=await response.json();
      const r=body.result;
      if(!sessionId || body.success!==true || r?.formFilled!==true || r?.optionSelected!==true || r?.clickVerified!==true) result=json({error:"fixture_not_verified"},502);
      else result=json({status:"passed",formFilled:true,optionSelected:true,clickVerified:true,syntheticOnly:true});
    }
  } catch {result=json({error:"browser_test_failed"},502);}
  finally {
    if(sessionId) {try {await env.BROWSER.closeSession(sessionId);} catch {cleanupFailed=true;}}
  }
  if(cleanupFailed) return json({error:"session_cleanup_failed"},502);
  return result;
}
export default {fetch:handle};
