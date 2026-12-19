"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Reincarca datele paginii cat timp ceva e in lucru (import, transcriere, randare). */
export function AutoRefresh({ active, ms = 2500 }: { active: boolean; ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [active, ms, router]);
  return null;
}
