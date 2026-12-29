"use client";

import {
  useRouter,
} from "next/navigation";

import {
  useState,
} from "react";

import {
  LogOut,
} from "lucide-react";

import { signOut } from "@/lib/cloudflare/portal";

export default function PartnerLogoutButton() {
  const router =
    useRouter();

  const [
    loading,
    setLoading,
  ] =
    useState(false);

  async function logout() {
    if (loading) {
      return;
    }

    setLoading(true);

    try {
      await signOut();
    } catch {
      setLoading(false);
      window.alert("Déconnexion impossible. Veuillez réessayer.");
      return;
    }
    router.replace("/partenaire/connexion");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={
        logout
      }
      disabled={
        loading
      }
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white/65 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5">
        <LogOut className="h-[17px] w-[17px]" />
      </div>

      <span>
        {loading
          ? "Déconnexion..."
          : "Déconnexion"}
      </span>
    </button>
  );
}
