"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleAlert, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { PlatformIcon } from "@/components/brand/platform-icons";
import type { ResyncResult } from "@/server/meta/resync";
import type { PageChange } from "@/server/meta/stats";

const LABEL: Record<PageChange["field"], string> = { name: "Name", photo: "Photo", followers: "Followers", views: "Views", reels: "Reels" };
const show = (v: PageChange["from"]) => (v == null ? "none" : typeof v === "number" ? v.toLocaleString("en-US") : v);

/** Verifica totul in Meta (nume, poza, urmaritori, views), corecteaza pe loc si arata ce s-a schimbat. */
export function ResyncButton({ pageId }: { pageId?: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResyncResult | null>(null);
  const router = useRouter();
  const toast = useToast();
  const run = async () => {
    setBusy(true);
    try {
      setResult(await api<ResyncResult>("/api/stats/refresh", { method: "POST", json: { pageId } }));
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  };
  return (
    <>
      <Button size="sm" variant="secondary" disabled={busy} onClick={run} title="Check name, photo, followers and views with Facebook and Instagram, and fix what is different">
        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> {busy ? "Checking..." : "Resync"}
      </Button>
      {result && createPortal(<ResyncReport result={result} onClose={() => setResult(null)} />, document.body)}
    </>
  );
}

function ResyncReport({ result, onClose }: { result: ResyncResult; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const failed = result.pages.filter((p) => p.error);
  const changed = result.pages.filter((p) => !p.error && (p.changes.length > 0 || p.isNew || p.unreadPosts > 0));
  const same = result.checked - failed.length - changed.length;
  const problems = failed.length + result.accountErrors.length;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Resync result" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-card shadow-2xl sm:rounded-2xl">
        <div className="flex items-start gap-3 border-b border-border px-5 py-4">
          {problems ? <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-danger" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" />}
          <div className="min-w-0 flex-1">
            <div className="font-display font-semibold">{problems ? `${problems} could not be checked` : "Everything matches Facebook and Instagram"}</div>
            <div className="text-sm text-muted">{result.checked - failed.length} of {result.checked} checked, {changed.length} updated, {same} already correct</div>
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 rounded-lg p-2 text-muted hover:text-fg"><X className="h-5 w-5" /></button>
        </div>
        <div className="divide-y divide-border overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          {result.accountErrors.map((a) => (
            <div key={a.name} className="px-5 py-3 text-sm">
              <div className="font-medium">Login {a.name}</div>
              <div className="mt-1 text-danger">{a.error}</div>
            </div>
          ))}
          {[...failed, ...changed].map((p) => (
            <div key={p.pageId} className="px-5 py-3 text-sm">
              <div className="flex items-center gap-2 font-medium"><PlatformIcon platform={p.platform} className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{p.name}</span>{p.isNew && <span className="text-xs text-ok">new</span>}</div>
              {p.error && <div className="mt-1 text-danger">{p.error.replace(/[.\s]*$/, ".")} The numbers you see are old.</div>}
              {p.changes.map((c) => (
                <div key={c.field} className="mt-1 flex justify-between gap-4 text-[13px]">
                  <span className="text-muted">{LABEL[c.field]}</span>
                  <span className="min-w-0 text-right tabular-nums">{c.field === "photo" ? "updated" : <><span className="text-subtle">{show(c.from)} to </span>{show(c.to)}</>}</span>
                </div>
              ))}
              {p.gonePosts > 0 && <div className="mt-1 text-[13px] text-subtle">{p.gonePosts} {p.gonePosts === 1 ? "post is" : "posts are"} no longer on the Page, so not counted.</div>}
              {p.unreadPosts > 0 && <div className="mt-1 text-[13px] text-warn">Meta gave no views for {p.unreadPosts} {p.unreadPosts === 1 ? "post" : "posts"}.</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
