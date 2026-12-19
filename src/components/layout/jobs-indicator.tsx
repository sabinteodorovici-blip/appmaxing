"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

type J = { id: string; type: string; status: string; progress: number };

export function JobsIndicator() {
  const [jobs, setJobs] = useState<J[]>([]);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch("/api/jobs");
        if (r.ok && alive) setJobs(await r.json());
      } catch {}
    };
    tick();
    const t = setInterval(tick, 2500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const running = jobs.filter((j) => j.status === "running");
  if (!jobs.length)
    return (
      <span className="flex items-center gap-2 text-xs text-subtle">
        <span className="h-2 w-2 rounded-full bg-ok/80" /> Worker liber
      </span>
    );
  const label: Record<string, string> = { ingest: "import", transcribe: "transcriere", render: "randare" };
  return (
    <Link href="/renders" className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted hover:text-fg">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-volt" />
      {running.length ? `${running.length} ${label[running[0].type] ?? running[0].type} in lucru` : "In asteptare"}
      {jobs.length > running.length && <span className="text-subtle">+{jobs.length - running.length} in coada</span>}
    </Link>
  );
}
