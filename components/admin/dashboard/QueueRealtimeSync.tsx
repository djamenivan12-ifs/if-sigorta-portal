"use client";

import { useRefreshOnChange } from "@/lib/cloudflare/refresh";

export default function QueueRealtimeSync() {
  useRefreshOnChange();
  return null;
}
