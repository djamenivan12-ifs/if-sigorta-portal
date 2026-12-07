"use client";

import Link from "next/link";

import {
  useRouter,
} from "next/navigation";

import UserMenu from "./UserMenu";
import QuickSearch from "./QuickSearch";

import {
  Bell,
  Menu,
  Plus,
} from "lucide-react";

import type {
  NotificationLevel,
} from "@/lib/admin/getNotificationSummary";

type HeaderProps = {
  userEmail?:
    | string
    | null;

  role:
    | "admin"
    | "agent";

  notificationCount:
    number;

  notificationLevel:
    NotificationLevel;

  onOpenMobileMenu:
    () => void;
};

export default function Header({
  userEmail,
  role,
  notificationCount,
  notificationLevel,
  onOpenMobileMenu,
}: HeaderProps) {
  const router =
    useRouter();

  const notificationBadgeClassName =
    getNotificationBadgeClassName(
      notificationLevel,
    );

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-2 px-3 sm:h-[72px] sm:gap-3 sm:px-4 lg:h-[72px] lg:px-8">
        {/* MOBILE MENU */}

        <button
          type="button"
          aria-label="Ouvrir le menu"
          onClick={
            onOpenMobileMenu
          }
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 sm:h-11 sm:w-11 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* DESKTOP SEARCH */}

        <div className="hidden min-w-0 flex-1 lg:block">
          <QuickSearch/>
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
          {/* NEW REQUEST */}

          <Link
            href="/demande/etape-1"
            className="hidden min-h-11 items-center gap-2 rounded-lg bg-brand-lime px-4 text-sm font-black text-brand-navy transition hover:bg-brand-lime md:flex"
          >
            <Plus className="h-4 w-4" />

            Nouvelle demande
          </Link>

          {/* NOTIFICATIONS */}

          <button
            type="button"
            onClick={() => {
              router.push(
                "/admin/notifications",
              );
            }}
            aria-label={
              notificationLevel === "unavailable"
                ? "Notifications temporairement indisponibles"
                : notificationCount > 0
                ? `${notificationCount} notification${notificationCount > 1 ? "s" : ""}`
                : "Notifications"
            }
            title={
              notificationCount > 0
                ? `${notificationCount} dossier${notificationCount > 1 ? "s" : ""} nécessite${notificationCount > 1 ? "nt" : ""} votre attention`
                : "Aucune notification"
            }
            className="relative z-10 flex h-10 w-10 touch-manipulation items-center justify-center rounded-lg border border-slate-200 bg-white transition hover:bg-slate-50 active:bg-slate-100 sm:h-11 sm:w-11"
          >
            <Bell
              className={`pointer-events-none h-5 w-5 ${
                notificationLevel ===
                "critical"
                  ? "text-red-600"
                  : notificationLevel ===
                      "late"
                    ? "text-orange-600"
                    : notificationLevel ===
                        "watch"
                      ? "text-amber-600"
                      : "text-slate-600"
              }`}
            />

            {notificationCount >
              0 && (
              <span
                className={`pointer-events-none absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px] font-bold shadow-sm ring-2 ring-white sm:-right-2 sm:-top-2 sm:h-6 sm:min-w-6 sm:px-1.5 sm:text-[10px] ${notificationBadgeClassName}`}
              >
                {notificationCount >
                99
                  ? "99+"
                  : notificationCount}
              </span>
            )}
          </button>

          {/* USER */}

          <UserMenu
            userEmail={
              userEmail
            }
            role={role}
          />
        </div>
      </div>

      {/* MOBILE SEARCH */}

      <div className="border-t border-slate-100 px-3 py-2.5 sm:px-4 sm:py-3 lg:hidden">
        <QuickSearch/>
      </div>
    </header>
  );
}

function getNotificationBadgeClassName(
  level:
    NotificationLevel,
) {
  switch (level) {
    case "critical":
      return "bg-red-500 text-white";

    case "late":
      return "bg-orange-500 text-white";

    case "watch":
      return "bg-amber-400 text-amber-950";

    default:
      return "bg-slate-500 text-white";
  }
}