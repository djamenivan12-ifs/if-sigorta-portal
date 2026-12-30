// The operator signs in directly on Skyline. Never inspect credentials,
// response bodies, browser storage, account balances or customer data.
export const site = "https://skylinegroupsigorta.com";
const api = "https://api.skylinegroupsigorta.com";
export const login = site + "/login";
const dashboard = site + "/";

// Each invocation owns one context. A failed submission consumes its allowance.
export function loginGate() {
  let ready = false, submitted = false, stopped = false;
  return {
    arm() { if (!submitted && !stopped) ready = true; },
    stop() { stopped = true; },
    attempted() { return submitted; },
    allow({url,method,kind,navigation,main,current}) {
      if (stopped || !main) return false;
      let u;
      try { u = new URL(url); } catch { return false; }
      if (u.username || u.password || u.protocol !== "https:") return false;
      if (navigation) return method === "GET" && (url === login || (submitted && url === dashboard));
      if (current !== login && current !== dashboard) return false;
      // Also block side effects exposed through mislabelled GET endpoints.
      if (["xhr","fetch"].includes(kind)) {
        let action;
        try { action=decodeURIComponent(u.pathname+u.search); } catch { return false; }
        if (/%[0-9a-f]{2}|purchas|payment|issue|quote|checkout|order|upload|sat[iı]n|odeme|ödeme|teklif|tanzim|yukle|yükle|buy|createpolicy|addcredit/i.test(action)) return false;
      }
      if (u.origin === site) return ["GET","HEAD"].includes(method) &&
        ["script","stylesheet","image","font","manifest","other","fetch","xhr"].includes(kind);
      if (u.origin !== api || !["fetch","xhr"].includes(kind)) return false;
      if (method === "GET" || method === "OPTIONS") return true;
      if (method !== "POST" || !ready || submitted || current !== login || u.search || u.hash ||
          !/\/(?:login|userlogin|loginuser|sign-?in|authenticate|authentication|auth|token|session|giris)\/?$/i.test(u.pathname)) return false;
      submitted = true;
      return true;
    },
  };
}

export async function supervisedLogin(browser, {onReady=()=>{}, timeoutMs=900000}={}) {
  const gate=loginGate();
  let verified=false, closed=false, reason="login_page_unavailable", authResponse=false, denied=false;
  try {
    const context=await browser.newContext({acceptDownloads:false, serviceWorkers:"block"});
    const page=await context.newPage();
    const challenge=page.locator('iframe[src*="captcha" i]:visible,iframe[src*="challenge" i]:visible,input[autocomplete="one-time-code"]:visible,[data-sitekey]:visible');
    context.on("page",other=>{if(other!==page){gate.stop();void other.close().catch(()=>{});}});
    page.on("dialog",d=>{void d.dismiss().catch(()=>{});});
    await context.routeWebSocket("**/*",socket=>socket.close());
    await context.route("**/*",async route=>{
      const r=route.request();
      let allowed=false;
      try {
        allowed=gate.allow({url:r.url(),method:r.method(),kind:r.resourceType(),navigation:r.isNavigationRequest(),
          main:r.frame()===page.mainFrame(),current:page.url()});
      } catch { /* unknown frame */ }
      if (!allowed) {
        if (r.method()==="POST" && page.url()===login && r.url().startsWith(api+"/")) denied=true;
        return route.abort();
      }
      // Never forward a sign-in submission to a redirected destination.
      if (r.method()==="POST") {
        const reply=await route.fetch({maxRedirects:0, maxRetries:0, timeout:20000}).catch(()=>null);
        if (!reply || (reply.status()>=300 && reply.status()<400)) {
          denied=true;
          return route.abort();
        }
        authResponse=reply.ok();
        denied=!authResponse;
        return route.fulfill({response:reply});
      }
      return route.continue();
    });
    await page.goto(login,{waitUntil:"domcontentloaded",timeout:30000});
    const field=page.locator('input[type="password"]:visible');
    await field.waitFor({state:"visible",timeout:18000});
    const button=page.getByRole("button",{name:"Giriş Yap",exact:true});
    if (page.url()!==login || await field.count()!==1 || await button.count()!==1 || !await button.isVisible())
      throw Error("unsupported login");
    if (await challenge.count()) {reason="challenge";throw Error(reason);}
    gate.arm();
    onReady();
    reason="closed_before_verification";
    const deadline=Date.now()+timeoutMs;
    let submittedAt=0;
    while (!page.isClosed() && Date.now()<deadline) {
      if (await challenge.count()) {reason="challenge";break;}
      if (denied) {reason="login_unconfirmed";break;}
      if (gate.attempted() && !submittedAt) submittedAt=Date.now();
      if (submittedAt && Date.now()-submittedAt>35000) {reason="login_unconfirmed";break;}
      if (page.url()===dashboard && authResponse && submittedAt && context.pages().length===1 &&
          await field.count()===0 && await page.getByText("Kredi Bilgileri",{exact:true}).isVisible() &&
          await page.getByText(/Mevcut krediniz/i).first().isVisible()) {
        verified=true;
        reason="dashboard_verified";
        break;
      }
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    if (Date.now()>=deadline) reason="operator_timeout";
  } catch { if (gate.attempted()) reason="login_unconfirmed"; }
  finally {
    gate.stop();
    try {await browser.close();closed=true;} catch {reason="cleanup_unconfirmed";}
  }
  return {verified:verified&&closed,reason,submitted:gate.attempted(),closed,canPurchase:false,canUpload:false};
}
