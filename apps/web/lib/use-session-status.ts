"use client";
import { useEffect, useState } from "react";

export function useSessionStatus(hint: boolean, enabled = true) {
  const [status, setStatus] = useState<"checking" | "guest" | "member" | "unknown">(
    hint ? "checking" : "guest",
  );
  useEffect(() => {
    if (!enabled) return;
    let current: AbortController | undefined;
    async function check() {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch("/api/v1/me", {
          cache: "no-store", credentials: "same-origin", signal: controller.signal,
        });
        const member = response.ok && (await response.json()).workspace?.id;
        if (controller === current) {
          setStatus(member ? "member" : response.status === 401 ? "guest" : "unknown");
        }
      } catch {
        if (controller === current) setStatus("unknown");
      } finally {
        clearTimeout(timer);
      }
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void check();
    }
    if (hint) void check();
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", check);
    return () => {
      current?.abort();
      current = undefined;
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", check);
    };
  }, [hint, enabled]);
  return status;
}
