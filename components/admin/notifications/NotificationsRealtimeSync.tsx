"use client";

import { useRefreshOnChange } from "@/lib/cloudflare/refresh";

export default function NotificationsRealtimeSync() {
  useRefreshOnChange();
  return null;
}
