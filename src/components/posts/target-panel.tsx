"use client";
import { useState } from "react";
import { Ban, CalendarClock, ExternalLink, RotateCw, Send, Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field } from "@/components/ui/form";
import { AiTag } from "@/components/ui/ai-tag";
import { PlatformBadge, StatusBadge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { fmtDateTime, fromLocalInput, pageLocalTime, relativeIn, toLocalInput, type TargetRow } from "./common";

const LOCKED = ["published", "publishing"];

/** Detaliile unei programari (o Pagina) si actiunile pe ea. */
export function TargetPanel({ row, onClose, onChanged }: { row: TargetRow; onClose: () => void; onChanged: () => void }) {
  const t = row.target;
  const toast = useToast();
  const [when, setWhen] = useState(() => toLocalInput(t.scheduledAt ?? Date.now() + 3600_000));
  const [caption, setCaption] = useState(t.caption);
  const [busy, setBusy] = useState(false);
  const locked = LOCKED.includes(t.status);

  const act = async (json: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const res = await api<{ warnings?: string[] }>(`/api/targets/${t.id}`, { method: "PATCH", json });
      if (res.warnings?.length) toast(`Moved, but: ${res.warnings.join("; ")}`, "error");
      else toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const local = t.scheduledAt ? pageLocalTime(t.scheduledAt, row.timezone) : null;

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-border bg-bg/95 shadow-2xl backdrop-blur">
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="truncate font-display font-semibold">{row.pageName}</span><PlatformBadge platform={row.platform} /></div>
          {row.aiInfluencer && <AiTag className="mt-1.5" />}
          <div className="mt-1 truncate text-xs text-muted">{row.postTitle}</div>
        </div>
        <button onClick={onClose} className="rounded p-1 text-muted hover:text-fg"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <div className="mx-auto w-full max-w-[280px]">
          <div className="aspect-[9/16] w-full overflow-hidden rounded-xl border border-border bg-black">
            {row.renderUrl ? (
              <video key={row.renderUrl} src={row.renderUrl} poster={row.renderThumbUrl ?? undefined} controls playsInline preload="metadata" className="h-full w-full object-contain" />
            ) : (row.renderThumbUrl || row.videoThumbUrl) ? (
              <div className="relative h-full w-full">
                <img src={(row.renderThumbUrl || row.videoThumbUrl)!} alt="" className="h-full w-full object-cover opacity-60" />
                <span className="absolute inset-x-0 bottom-3 text-center text-xs text-muted">{row.renderStatus && row.renderStatus !== "done" ? `Rendering (${row.renderStatus})...` : "No render yet"}</span>
              </div>
            ) : null}
          </div>
          {t.caption && (
            <div className="mt-2 rounded-lg border border-border bg-card p-3 text-xs">
              <div className="mb-1 font-semibold text-fg">{row.pageName}</div>
              <p className="whitespace-pre-wrap text-muted">{t.caption}</p>
            </div>
          )}
        </div>
        <div className="flex gap-4">
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2"><StatusBadge status={t.status} />{row.renderStatus && row.renderStatus !== "done" && <span className="text-xs text-subtle">render: {row.renderStatus}</span>}</div>
            <div>
              <div className="text-fg">{t.publishedAt ? fmtDateTime(t.publishedAt) : fmtDateTime(t.scheduledAt)}</div>
              <div className="text-xs text-subtle">
                {t.publishedAt ? "published" : t.scheduledAt ? relativeIn(t.scheduledAt) : "no time set"}
                {local && ` · ${local} Page time`}
              </div>
            </div>
            {t.attempts > 0 && <div className="text-xs text-subtle">{t.attempts} attempts{t.publisher && ` · ${t.publisher}`}</div>}
            {t.externalId && (
              <div className="text-xs text-muted">
                ID: <span className="font-mono">{t.externalId}</span>
                {t.externalUrl && <a href={t.externalUrl} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-volt hover:underline">open <ExternalLink className="h-3 w-3" /></a>}
              </div>
            )}
          </div>
        </div>
        {t.error && <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">{t.error}</div>}

        {!locked && (
          <>
            <div>
              <Field label="Move to">
                <div className="flex gap-2">
                  <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                  <Button variant="secondary" disabled={busy} onClick={() => { const at = fromLocalInput(when); if (at) act({ action: "reschedule", at }, "Rescheduled"); }}>
                    <CalendarClock className="h-4 w-4" /> Muta
                  </Button>
                </div>
              </Field>
              <button className="mt-2 inline-flex items-center gap-1.5 text-xs text-volt hover:underline" disabled={busy} onClick={() => act({ action: "auto" }, "Moved to the next free slot")}>
                <Wand2 className="h-3.5 w-3.5" /> Urmatorul loc liber care respecta regulile
              </button>
            </div>
            <Field label="Caption for this Page">
              <Textarea rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} />
            </Field>
            {caption !== t.caption && <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ action: "caption", caption }, "Caption saved")}>Save caption</Button>}
          </>
        )}
        {locked && <div className="whitespace-pre-wrap rounded-lg border border-border bg-bg-soft p-3 text-[13px] text-muted">{t.caption}</div>}
      </div>
      {!locked && (
        <div className="flex flex-wrap gap-2 border-t border-border p-4">
          {(t.status === "failed" || t.status === "canceled") && (
            <Button variant="primary" disabled={busy} onClick={() => act({ action: "retry" }, "Rescheduled")}><RotateCw className="h-4 w-4" /> Retry</Button>
          )}
          {(t.status === "scheduled" || t.status === "draft") && (
            <Button variant="primary" disabled={busy} onClick={() => act({ action: "publish-now" }, "Queued for publishing")}><Send className="h-4 w-4" /> Publish now</Button>
          )}
          {t.status !== "canceled" && (
            <Button variant="danger" disabled={busy} onClick={() => act({ action: "cancel" }, "Canceled")}><Ban className="h-4 w-4" /> Cancel</Button>
          )}
        </div>
      )}
    </div>
  );
}
