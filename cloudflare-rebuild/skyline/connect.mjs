import { supervisedLogin } from "./login-only.mjs";
import { chromium } from "playwright-core";

const permitted=process.argv.length===3 && process.argv[2]==="--supervised-login" &&
  !process.env.PWDEBUG && !process.env.DEBUG && !process.env.NODE_DEBUG;
if (!permitted) throw Error("Supervised login only. Disable diagnostic logging.");
const cleanEnv=Object.fromEntries(Object.entries(process.env).filter(([name])=>
  /^(?:Path|SystemRoot|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|TEMP|TMP|WINDIR|HOMEDRIVE|HOMEPATH|COMSPEC|PATHEXT|LANG|DISPLAY|HOME)$/i.test(name)));
try {
  const browser=await chromium.launch({channel:"chrome",headless:false,chromiumSandbox:true,env:cleanEnv,
    args:["--disable-background-networking","--disable-sync","--disable-extensions"]});
  const check=await supervisedLogin(browser,{onReady:()=>console.log("SKYLINE_LOGIN_READY")});
  console.log(JSON.stringify(check));
  if (!check.verified) process.exitCode=1;
} catch {
  console.error("Skyline login could not start. No retry.");
  process.exitCode=1;
}
