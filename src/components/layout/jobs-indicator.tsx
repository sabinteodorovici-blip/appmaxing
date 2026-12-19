"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

type J = { id: string; type: string; status: string; progress: number };
type W = { online: boolean; lastSeen: number | null; name: string | null };

export function JobsIndicator() {
  const [jobs, setJobs] = useState<J[]>([]);
  const [worker, setWorker] = useState<W | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      let busy = false;
      try {
        // Doar cand tab-ul e vizibil: pe Vercel fiecare cerere e o invocare de functie.
        if (document.visibilityState === "visible") {
          const r = await fetch("/api/jobs?worker=1");
          if (r.ok && alive) {
            const d = (await r.json()) as { jobs: J[]; worker: W };
            setJobs(d.jobs);
            setWorker(d.worker);
            busy = d.jobs.length > 0;
          }
        }
      } catch {}
      if (alive) timer = setTimeout(tick, busy ? 2500 : 8000);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  const running = jobs.filter((j) => j.status === "running");
  const offline = worker && !worker.online;
  if (offline)
    return (
      <span
        className="flex items-center gap-2 rounded-full border border-warn/40 bg-warn/10 px-3 py-1 text-xs text-warn"
        title="Porneste worker-ul pe Mac (pnpm worker) ca importurile, transcrierile si randarile sa ruleze."
      >
        <span className="h-2 w-2 rounded-full bg-warn" /> Worker oprit{jobs.length ? ` · ${jobs.length} in asteptare` : ""}
      </span>
    );
  if (!jobs.length)
    return (
      <span className="flex items-center gap-2 text-xs text-subtle" title={worker?.name ? `Worker: ${worker.name}` : undefined}>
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
