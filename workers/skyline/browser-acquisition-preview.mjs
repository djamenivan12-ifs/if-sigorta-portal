// Account acquisition availability only; not a daily time-budget meter.
// Never export session IDs or raw provider errors.
export function reviewAcquisition(v){
 const base={browserInvoked:false,automaticRetryAllowed:false};
 if(!Array.isArray(v?.activeSessions)||![v.allowedBrowserAcquisitions,v.maxConcurrentSessions,v.timeUntilNextAllowedBrowserAcquisition].every(n=>Number.isSafeInteger(n)&&n>=0)||v.maxConcurrentSessions===0)return {...base,status:"held",reason:"limits_unverified"};
 if(v.activeSessions.length>=v.maxConcurrentSessions)return {...base,status:"held",reason:"concurrency_limit"};
 if(v.allowedBrowserAcquisitions===0||v.timeUntilNextAllowedBrowserAcquisition>0)return {...base,status:"held",reason:"acquisition_rate_limit"};
 return {...base,status:"available",reason:"acquisition_available"};
}
export function classifyLaunchFailure(error){
 const message=typeof error?.message==="string"?error.message:"";
 if(/browser time limit exceeded/i.test(message))return "daily_browser_limit";
 if(/\b429\b/.test(message))return "browser_rate_or_quota_limit";
 return "browser_launch_unverified";
}
