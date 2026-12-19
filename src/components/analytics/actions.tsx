"use client";
import { useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Plug, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/components/ui/api";
import { openConnect } from "@/components/connect/connect-account";

export function RefreshStatsButton({ label = "Refresh stats" }: { label?: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <Button size="sm" variant="secondary" disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api<{ pages: number; posts: number; errors: number }>("/api/stats/refresh", { method: "POST" });
          toast(`Updated ${r.pages} Pages and ${r.posts} posts${r.errors ? ` (${r.errors} could not be read)` : ""}`);
          router.refresh();
        } catch (e) {
          toast((e as Error).message, "error");
        }
        setBusy(false);
      }}>
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> {label}
    </Button>
  );
}

export function ConnectCta({ workspaceId, label = "Connect account", variant = "primary" }: { workspaceId?: string; label?: string; variant?: "primary" | "secondary" }) {
  return (
    <Button size="sm" variant={variant} onClick={() => openConnect(workspaceId)}>
      <Plug className="h-4 w-4" /> {label}
    </Button>
  );
}

/** Select care schimba un parametru din URL (ex. ?days=30 sau ?ws=...). */
export function ParamSelect({ name, value, options, className }: { name: string; value: string; options: Array<{ value: string; label: string }>; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  return (
    <Select className={className ?? "h-9 w-auto min-w-40 text-[13px]"} value={value}
      onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        if (e.target.value) q.set(name, e.target.value);
        else q.delete(name);
        router.push(`${pathname}?${q}`, { scroll: false });
      }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );
}
