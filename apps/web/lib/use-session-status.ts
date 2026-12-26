"use client";
import { api, ApiError } from "./api";
import { useEffect, useState } from "react";

export function useSessionStatus(hint: boolean, enabled = true) {
  const [status, setStatus] = useState<
    "checking" | "guest" | "member" | "unknown"
  >(hint ? "checking" : "guest");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let checking = false;
    async function check() {
      if (checking) return;
      checking = true;
      try {
        const me = await api<{ workspace?: { id: string } }>("/api/v1/me");
        if (active) setStatus(me.workspace?.id ? "member" : "unknown");
      } catch (error) {
        if (active)
          setStatus(
            error instanceof ApiError && error.status === 401
              ? "guest"
              : "unknown",
          );
      } finally {
        checking = false;
      }
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void check();
    }
    if (hint) void check();
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", check);
    };
  }, [hint, enabled]);
  return status;
}
