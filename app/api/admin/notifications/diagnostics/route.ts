import {NextResponse} from "next/server";
import {requireApiRole} from "@/lib/auth/requireApiRole";
import {notificationDiagnostics} from "@/lib/notifications/diagnostics";
export async function GET(){
 const auth=await requireApiRole(["admin"]);if(!auth.success)return auth.response;
 return NextResponse.json(await notificationDiagnostics(),{headers:{"Cache-Control":"private, no-store"}});
}
