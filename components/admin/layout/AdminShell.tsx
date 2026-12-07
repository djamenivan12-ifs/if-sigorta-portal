"use client";

import type {
  ReactNode,
} from "react";

import {
  useRef,
  useState,
} from "react";

import {
  X,
} from "lucide-react";

import "./AdminPages.css";
import Header from "./Header";
import {SummaryContext} from "./SummaryBridge";
import type {NotificationSummary} from "@/lib/admin/getNotificationSummary";
import MobileQuickNav from "./MobileQuickNav";
import Sidebar from "./Sidebar";

import type {
  NotificationLevel,
} from "@/lib/admin/getNotificationSummary";

import {useModalFocus} from "@/lib/browser/useModalFocus";

type AdminShellProps = {
  children: ReactNode;
  summarySlot?: ReactNode;

  role:
    | "admin"
    | "agent";

  userEmail?:
    | string
    | null;

  urgentRenewalCount:
    number;

  notificationCount:
    number;

  notificationLevel:
    NotificationLevel;
};

export default function AdminShell({
  children,
  summarySlot,
  role,
  userEmail,
  urgentRenewalCount,
  notificationCount,
  notificationLevel,
}: AdminShellProps) {
  const [
    mobileMenuOpen,
    setMobileMenuOpen,
  ] =
    useState(false);

  const [summary,setSummary]=useState<NotificationSummary>({count:notificationCount,level:notificationLevel,renewalCount:urgentRenewalCount});
  const menuRef=useRef<HTMLDivElement>(null);
  useModalFocus(mobileMenuOpen,menuRef,()=>setMobileMenuOpen(false));


  return (
    <SummaryContext.Provider value={setSummary}>
    {summarySlot}
    <div className={`if-workspace min-h-screen text-brand-navy ${role === "admin" ? "if-admin-workspace bg-brand-ice" : "bg-[#F5F8FB]"}`}>
      {/* SIDEBAR DESKTOP */}

      <div className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:block lg:w-[244px]">
        <Sidebar
          role={role}
          urgentRenewalCount={
            summary.renewalCount ?? 0
          }
        />
      </div>

      {/* SIDEBAR MOBILE / TABLET */}

      {mobileMenuOpen && (
        <div ref={menuRef} role="dialog" aria-modal="true" aria-label="Navigation" tabIndex={-1} className="fixed inset-0 z-[70] lg:hidden">
          <button
            type="button"
            aria-label="Fermer le menu"
            onClick={() =>
              setMobileMenuOpen(
                false,
              )
            }
            className="absolute inset-0 bg-slate-950/30 backdrop-blur-[2px]"
          />

          <div className="absolute inset-y-0 left-0 w-[86%] max-w-[300px] shadow-2xl sm:w-[72%] sm:max-w-[320px]">
            <div className="absolute right-3 top-3 z-10">
              <button
                type="button"
                aria-label="Fermer le menu"
                onClick={() =>
                  setMobileMenuOpen(
                    false,
                  )
                }
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <Sidebar
              role={role}
              urgentRenewalCount={
                summary.renewalCount ?? 0
              }
              onNavigate={() =>
                setMobileMenuOpen(
                  false,
                )
              }
            />
          </div>
        </div>
      )}

      {/* MAIN */}

      <div className="min-h-screen lg:pl-[244px]">
        <Header
          userEmail={
            userEmail
          }
          role={role}
          notificationCount={
            summary.count
          }
          notificationLevel={
            summary.level
          }
          onOpenMobileMenu={() =>
            setMobileMenuOpen(
              true,
            )
          }
        />

        <main id="workspace-content" className="min-h-[calc(100vh-7rem)] pb-20 lg:min-h-[calc(100vh-5rem)] lg:pb-0">
          {children}
        </main>
        <MobileQuickNav role={role}/>
      </div>
    </div>
    </SummaryContext.Provider>
  );
}
