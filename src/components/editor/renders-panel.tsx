"use client";
import { useCallback, useEffect, useState } from "react";
import { Download, RotateCw, X } from "lucide-react";
import { PlatformBadge, Progress, StatusBadge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import type { VariantParams } from "@/lib/variant";

export type RenderRow = {
  render: { id: string; status: string; progress: number; error: string | null; outputPath: string | null; thumbPath: string | null; createdAt: number; variantParams: VariantParams; durationMs: number | null };
  pageName: string | null;
  platform: string | null;
};

export function useRenders(editId: string) {
  const [rows, setRows] = useState<RenderRow[]>([]);
  const load = useCallback(async () => {
    try {
      setRows(await api<RenderRow[]>(`/api/renders?editId=${editId}`));
    } catch {}
  }, [editId]);
  useEffect(() => {
    api<RenderRow[]>(`/api/renders?editId=${editId}`).then(setRows, () => {});
  }, [editId]);
  const busy = rows.some((r) => r.render.status === "queued" || r.render.status === "running");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [busy, load]);
  return { rows, reload: load, busy };
}

export function RenderList({ rows, reload, editName }: { rows: RenderRow[]; reload: () => void; editName: string }) {
  if (!rows.length) return <p className="text-sm text-muted">Nicio randare pentru acest edit inca.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {rows.map(({ render: r, pageName, platform }) => (
        <div key={r.id} className="rounded-lg border border-border bg-bg-soft p-2">
          <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-black">
            {r.status === "done" && r.outputPath ? (
              <video src={`/api/files/${r.outputPath}`} poster={r.thumbPath ? `/api/files/${r.thumbPath}` : undefined} controls playsInline preload="none" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
                <StatusBadge status={r.status} />
                {r.status === "running" && <Progress value={r.progress} className="w-3/4" />}
                {r.error && <p className="line-clamp-6 text-[10px] text-danger">{r.error}</p>}
              </div>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <PlatformBadge platform={platform} />
              <div className="mt-1 truncate text-xs text-muted">{pageName ?? "Master"}</div>
            </div>
            <div className="flex shrink-0">
              {r.status === "done" && r.outputPath && (
                <a className="rounded p-1 text-muted hover:text-volt" title="Descarca" href={`/api/files/${r.outputPath}?download=${encodeURIComponent(`${editName}-${pageName ?? "master"}.mp4`)}`}><Download className="h-3.5 w-3.5" /></a>
              )}
              {(r.status === "error" || r.status === "canceled") && (
                <button className="rounded p-1 text-muted hover:text-volt" title="Reincearca" onClick={async () => { await api(`/api/renders/${r.id}/retry`, { method: "POST" }); reload(); }}><RotateCw className="h-3.5 w-3.5" /></button>
              )}
              {(r.status === "queued" || r.status === "running") && (
                <button className="rounded p-1 text-muted hover:text-danger" title="Anuleaza" onClick={async () => { await api(`/api/renders/${r.id}/cancel`, { method: "POST" }); reload(); }}><X className="h-3.5 w-3.5" /></button>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
