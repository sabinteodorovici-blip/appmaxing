import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

const tones = {
  neutral: "bg-card-hover text-muted border-border",
  volt: "bg-volt/10 text-volt border-volt/30",
  violet: "bg-violet/15 text-[#a996ff] border-violet/30",
  danger: "bg-danger/10 text-danger border-danger/30",
  warn: "bg-warn/10 text-warn border-warn/30",
  ok: "bg-ok/10 text-ok border-ok/30",
} as const;

export function Badge({ tone = "neutral", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [keyof typeof tones, string]> = {
    queued: ["neutral", "Queued"],
    running: ["violet", "Running"],
    done: ["ok", "Done"],
    error: ["danger", "Error"],
    canceled: ["warn", "Canceled"],
    importing: ["violet", "Importing"],
    ready: ["ok", "Ready"],
    draft: ["neutral", "Draft"],
    scheduled: ["volt", "Scheduled"],
    publishing: ["violet", "Publishing"],
    published: ["ok", "Published"],
    failed: ["danger", "Failed"],
    partial: ["warn", "Partial"],
    rendering: ["violet", "Rendering"],
  };
  const [tone, label] = map[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-border", className)}>
      <div className="h-full rounded-full bg-gradient-to-r from-volt to-[#d9ff8a] transition-all" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

export function PlatformBadge({ platform }: { platform: string | null | undefined }) {
  if (!platform) return <Badge tone="volt">Master</Badge>;
  const label: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", tiktok: "TikTok" };
  return <Badge tone="violet">{label[platform] ?? platform}</Badge>;
}
