"use client";
import {createContext,useContext,useEffect} from "react";
import type {NotificationSummary} from "@/lib/admin/getNotificationSummary";
export const SummaryContext=createContext<(summary:NotificationSummary)=>void>(()=>{});
export default function SummaryBridge({summary}:{summary:NotificationSummary}) {
 const update=useContext(SummaryContext);
 useEffect(()=>{update(summary);},[summary,update]);
 return null;
}
