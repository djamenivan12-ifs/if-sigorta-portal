export const metadata={robots:{index:false,follow:false}};
import {Suspense,type ReactNode} from "react";
import AdminShell from "@/components/admin/layout/AdminShell";
import SummaryBridge from "@/components/admin/layout/SummaryBridge";
import {requireRole} from "@/lib/auth/requireRole";
import {getNotificationSummary} from "@/lib/admin/getNotificationSummary";
async function NotificationSummary({role,userId}:{role:"admin"|"agent";userId:string}) {
 const summary=await getNotificationSummary({role,userId});
 return <SummaryBridge summary={summary}/>;
}
export default async function ProtectedAdminLayout({children}:{children:ReactNode}) {
 const {user,role}=await requireRole(["agent","admin"]);
 return <AdminShell role={role} userEmail={user.email} urgentRenewalCount={0} notificationCount={0} notificationLevel="unavailable"
 summarySlot={<Suspense fallback={null}><NotificationSummary role={role} userId={user.id}/></Suspense>}>
 {children}
 </AdminShell>;
}
