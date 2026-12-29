import "server-only";
import {cache} from "react";
import {cookies} from "next/headers";
import {getCloudflareContext} from "@opennextjs/cloudflare";

type Bindings = {
  API:{fetch(r:Request):Promise<Response>};
  DB:{prepare(sql:string):{bind(...params:unknown[]):{all<T>():Promise<{results:T[]}>}}};
};
export type Role = "admin" | "agent" | "partner";
export type User = {
  id:string; email:string; app_metadata:{role:Role};
  user_metadata:{first_name:string;last_name:string;name:string;[key:string]:string};
  created_at:string; last_sign_in_at:string|null; banned_until:string|null;
};
export type Principal = {user:User;role:Role;partnerId:string|null};
type Profile = {id:string;email:string;role:Role;display_name:string;is_active:number;partner_id:string|null;created_at:string;last_login:number|null};
export const profiles = "SELECT i.id, i.role, i.is_active, coalesce(c.email,p.email,'') email, " +
  "coalesce(s.display_name,p.manager_name,'') display_name,p.id partner_id,coalesce(s.created_at,p.created_at,'') created_at," +
  "(SELECT max(issued_at) FROM auth_sessions a WHERE a.user_id=i.id) last_login FROM auth_identities i " +
  "LEFT JOIN auth_credentials c ON c.user_id=i.id LEFT JOIN staff_profiles s ON s.user_id=i.id " +
  "LEFT JOIN partners p ON p.auth_user_id=i.id AND p.is_active=1";
export function cloud(){return getCloudflareContext().env as unknown as Bindings;}
export function toUser(p:Profile):User {
  const [first,...rest]=p.display_name.split(" ");
  return {id:p.id,email:p.email,app_metadata:{role:p.role},
    user_metadata:{first_name:first,last_name:rest.join(" "),name:p.display_name},
    created_at:p.created_at,last_sign_in_at:p.last_login?new Date(p.last_login*1000).toISOString():null,
    banned_until:p.is_active?null:"9999-12-31T23:59:59Z"};
}
export async function profilesFor(where:string,...values:unknown[]){
  const rows=await cloud().DB.prepare(profiles + " " + where).bind(...values).all<Profile>();
  return rows.results;
}
// Cache only within the current React render. Trust the session service, never browser roles.
export const principal = cache(async ():Promise<Principal|null>=>{
  const token=(await cookies()).get("__Host-if_session")?.value;
  if (!token || !/^[a-zA-Z0-9_-]{32,200}$/.test(token))return null;
  const response=await cloud().API.fetch(new Request("https://if-sigorta-api-preview.djamenivan12.workers.dev/api/auth/session",
    {headers:{cookie:"__Host-if_session="+token}}));
  if(!response.ok)return null;
  const {user}=await response.json() as {user?:{id:string;role:Role}};
  if(!user||!["admin","agent","partner"].includes(user.role))return null;
  const [profile]=await profilesFor("WHERE i.id=? AND i.role=? AND i.is_active=1",user.id,user.role);
  if (!profile || (user.role==="partner" && !profile.partner_id))return null;
  return {user:toUser(profile),role:user.role,partnerId:profile.partner_id};
});
export const getVerifiedUser = cache(async()=>{
  const p=await principal();
  return {data:{user:p?.user??null},error:p?null:new Error("unauthenticated")};
});
export async function createSessionClient() {
  return {auth:{getUser:getVerifiedUser}};
}
