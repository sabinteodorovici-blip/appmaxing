"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, RotateCw, Trash2, X } from "lucide-react";
import { PlatformBadge, Progress, StatusBadge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { formatBytes, formatDuration, timeAgo } from "@/lib/utils";

type Row = {
  render: { id: string; editId: string; status: string; progress: number; error: string | null; outputPath: string | null; thumbPath: string | null; createdAt: number; durationMs: number | null; sizeBytes: number | null };
  pageName: string | null; platform: string | null; editName: string; videoThumb: string | null;
};

export function AllRenders({ initial }: { initial: Row[] }) {
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState<"all" | "active" | "done" | "error">("all");
  const load = async () => setRows(await api<Row[]>("/api/renders?limit=300"));
  const busy = rows.some((r) => r.render.status === "queued" || r.render.status === "running");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [busy]);

  const shown = rows.filter(({ render: r }) =>
    filter === "all" ? true : filter === "active" ? r.status === "queued" || r.status === "running" : filter === "done" ? r.status === "done" : r.status === "error" || r.status === "canceled");

  return (
    <>
      <div className="mb-4"><Segmented value={filter} onChange={setFilter} options={[
        { value: "all", label: `Toate (${rows.length})` }, { value: "active", label: "In lucru" }, { value: "done", label: "Gata" }, { value: "error", label: "Erori" },
      ]} /></div>
      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-card text-left text-xs text-subtle">
            <tr><th className="px-4 py-3 font-medium">Video</th><th className="px-4 py-3 font-medium">Pagina</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Detalii</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-border bg-card/40">
            {shown.map(({ render: r, pageName, platform, editName, videoThumb }) => (
              <tr key={r.id} className="hover:bg-card/80">
                <td className="px-4 py-2.5">
                  <Link href={`/editor/${r.editId}`} className="flex items-center gap-3 hover:text-volt">
                    <div className="h-12 w-7 shrink-0 overflow-hidden rounded bg-bg-soft">
                      {(r.thumbPath ?? videoThumb) && <img src={`/api/files/${r.thumbPath ?? videoThumb}`} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <span className="max-w-56 truncate">{editName}</span>
                  </Link>
                </td>
                <td className="px-4 py-2.5"><div className="flex items-center gap-2"><PlatformBadge platform={platform} /><span className="text-muted">{pageName ?? "Master"}</span></div></td>
                <td className="px-4 py-2.5">
                  <StatusBadge status={r.status} />
                  {r.status === "running" && <Progress value={r.progress} className="mt-1.5 w-28" />}
                </td>
                <td className="max-w-72 px-4 py-2.5 text-xs text-subtle">
                  {r.error ? <span className="line-clamp-2 text-danger">{r.error}</span> : r.status === "done" ? `${formatDuration(r.durationMs)} · ${formatBytes(r.sizeBytes)}` : timeAgo(r.createdAt)}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex justify-end gap-1">
                    {r.outputPath && <a href={`/api/files/${r.outputPath}?download=${encodeURIComponent(`${editName}-${pageName ?? "master"}.mp4`)}`} className="rounded p-1.5 text-muted hover:text-volt" title="Descarca"><Download className="h-4 w-4" /></a>}
                    {(r.status === "error" || r.status === "canceled") && <button className="rounded p-1.5 text-muted hover:text-volt" title="Reincearca" onClick={async () => { await api(`/api/renders/${r.id}/retry`, { method: "POST" }); load(); }}><RotateCw className="h-4 w-4" /></button>}
                    {(r.status === "queued" || r.status === "running") && <button className="rounded p-1.5 text-muted hover:text-danger" title="Anuleaza" onClick={async () => { await api(`/api/renders/${r.id}/cancel`, { method: "POST" }); load(); }}><X className="h-4 w-4" /></button>}
                    <button className="rounded p-1.5 text-muted hover:text-danger" title="Sterge" onClick={async () => { if (confirm("Stergi randarea si fisierul?")) { await api(`/api/renders/${r.id}`, { method: "DELETE" }); load(); } }}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-muted">Nimic aici.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
