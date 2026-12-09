import {timingSafeEqual} from "node:crypto";
import {NextResponse} from "next/server";
import {notificationDiagnostics} from "@/lib/notifications/diagnostics";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request) {
 const secret=process.env.NOTIFICATION_DIAGNOSTICS_SECRET;
 const until=Date.parse(process.env.NOTIFICATION_DIAGNOSTICS_UNTIL??"");
 if(!secret||!Number.isFinite(until)||Date.now()>=until)return NextResponse.json({error:"Disabled"},{status:404,headers});
 const given=Buffer.from(request.headers.get("authorization")??""),expected=Buffer.from(`Bearer ${secret}`);
 if(given.length!==expected.length||!timingSafeEqual(given,expected))return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 return NextResponse.json(await notificationDiagnostics(),{headers});
}
