// Normal login only, with explicit operator authorization. Never buys, quotes,
// extracts tokens, persists session state, or bypasses a challenge.
const origin="https://skylinegroupsigorta.com";
const isLoginUrl=raw=>{try{const u=new URL(raw);return u.origin===origin&&u.pathname.replace(/\/+$/,"")==="/login"&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}};
const isDashboard=raw=>{try{const u=new URL(raw);return u.origin===origin&&u.pathname==="/"&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}};
export const selectors={username:'input:visible:not([disabled]):not([readonly]):is([type="text"],[type="email"],[type="tel"],input:not([type]))',password:'input[type="password"]:visible:not([disabled]):not([readonly])',challenge:'iframe[src*="captcha" i]:visible,iframe[src*="challenge" i]:visible,input[autocomplete="one-time-code"]:visible,[data-sitekey]:visible'};
const valid=v=>typeof v==="string"&&v.length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/u.test(v);
export async function authorizedLogin({page,username,password,authorized=false,observeDashboard,singlePage=()=>false}={}){
 let attempted=false;
 const result=(status,reason)=>({mode:"local_authorized_login_preview",status,reason,loginAttempted:attempted,authenticated:status==="passed",automaticRetryAllowed:false,purchasePerformed:false,creditRequestPerformed:false,uploaded:false,canPurchase:false,canUpload:false});
 if(authorized!==true||!valid(username)||!valid(password)||typeof observeDashboard!=="function")return result("blocked","invalid_login_configuration");
 try{
  if(!singlePage()||!isLoginUrl(page.url()))return result("blocked","unexpected_login_page");
  const user=page.locator(selectors.username),pass=page.locator(selectors.password),challenge=page.locator(selectors.challenge),submit=page.getByRole("button",{name:"Giriş Yap",exact:true});
  await pass.waitFor({state:"visible",timeout:10000});
  const ready=async()=>singlePage()&&isLoginUrl(page.url())&&await challenge.count()===0&&await user.count()===1&&await pass.count()===1&&await submit.count()===1&&await submit.isVisible()&&await user.isEditable()&&await pass.isEditable();
  if(!await ready())return result("blocked","login_layout_or_challenge");
  await user.fill(username);
  if(!await ready())return result("blocked","login_layout_changed");
  await pass.fill(password);
  if(!await ready()||!await submit.isEnabled())return result("blocked","login_layout_changed");
  attempted=true;
  await submit.click({timeout:10000});
  // Only one submission. Dashboard verifier must independently confirm the
  // expected authenticated structure on the original tab.
  if(await observeDashboard()!==true||!singlePage()||!isDashboard(page.url())||await challenge.count()!==0||await page.locator('input[type="password"]:visible').count()!==0)return result("blocked","authentication_not_verified");
  return result("passed","dashboard_verified_same_tab");
 }catch{return result("blocked",attempted?"login_outcome_unverified":"login_unavailable");}
}
