"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Check, Plug, Plus, X } from "lucide-react";
import { FacebookIcon, InstagramIcon, TiktokIcon, XIcon, YoutubeIcon } from "@/components/brand/platform-icons";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { cn } from "@/lib/utils";

type Ws = { id: string; name: string; color: string };
type Platform = "facebook" | "instagram" | "tiktok" | "youtube" | "x";

const PLATFORMS: Array<{ id: Platform; label: string; icon: typeof FacebookIcon; color: string; soon?: string }> = [
  { id: "facebook", label: "Facebook Pages", icon: FacebookIcon, color: "text-[#4c8dff]" },
  { id: "instagram", label: "Instagram", icon: InstagramIcon, color: "text-[#ff5ca8]" },
  { id: "tiktok", label: "TikTok", icon: TiktokIcon, color: "text-fg", soon: "Coming soon" },
  { id: "youtube", label: "YouTube", icon: YoutubeIcon, color: "text-[#ff4b4b]", soon: "Coming soon" },
  { id: "x", label: "X", icon: XIcon, color: "text-fg", soon: "Coming soon" },
];

const STEPS = ["Workspace", "Platform", "Connect"];

/** Deschide asistentul din orice pagina: window.dispatchEvent(new CustomEvent("am:connect", { detail: { workspaceId } })) */
export function openConnect(workspaceId?: string) {
  window.dispatchEvent(new CustomEvent("am:connect", { detail: { workspaceId } }));
}

export function ConnectAccountButton({ workspaces, metaReady, igReady }: { workspaces: Ws[]; metaReady: boolean; igReady: boolean }) {
  const [open, setOpen] = useState(false);
  const [initialWs, setInitialWs] = useState<string | undefined>();
  useEffect(() => {
    const h = (e: Event) => {
      setInitialWs((e as CustomEvent<{ workspaceId?: string }>).detail?.workspaceId);
      setOpen(true);
    };
    window.addEventListener("am:connect", h);
    return () => window.removeEventListener("am:connect", h);
  }, []);
  return (
    <>
      <Button size="sm" variant="primary" onClick={() => { setInitialWs(undefined); setOpen(true); }}>
        <Plug className="h-4 w-4" /> <span className="max-sm:hidden">Connect account</span><span className="sm:hidden">Connect</span>
      </Button>
      {open && createPortal(<ConnectDialog workspaces={workspaces} metaReady={metaReady} igReady={igReady} initialWorkspace={initialWs} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function ConnectDialog({ workspaces, metaReady, igReady, initialWorkspace, onClose }: { workspaces: Ws[]; metaReady: boolean; igReady: boolean; initialWorkspace?: string; onClose: () => void }) {
  const [step, setStep] = useState(initialWorkspace ? 1 : 0);
  const [wsId, setWsId] = useState<string | null>(initialWorkspace ?? workspaces[0]?.id ?? null);
  const [newWs, setNewWs] = useState("");
  const [creating, setCreating] = useState(workspaces.length === 0);
  const [platform, setPlatform] = useState<Platform>("facebook");
  // Instagram: login direct (fara Pagina) sau prin Facebook, pentru conturile legate de o Pagina.
  const [igVia, setIgVia] = useState<"instagram" | "facebook">("instagram");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const next = async () => {
    setError(null);
    if (step === 0 && creating && newWs.trim()) {
      setBusy(true);
      try {
        const w = await api<Ws>("/api/workspaces", { method: "POST", json: { name: newWs.trim() } });
        setWsId(w.id);
        setCreating(false);
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setStep((s) => s + 1);
  };

  const direct = platform === "instagram" && igVia === "instagram";
  const ready = direct ? igReady : metaReady;
  const connectUrl = () => {
    const q = new URLSearchParams({ back: "/pages" });
    if (wsId && !creating) q.set("workspace", wsId);
    if (direct) q.set("provider", "instagram");
    if (label.trim()) q.set("label", label.trim());
    return `/api/meta/login?${q}`;
  };

  const chosen = PLATFORMS.find((p) => p.id === platform)!;
  const wsName = creating ? newWs.trim() : workspaces.find((w) => w.id === wsId)?.name;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-xl rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-start justify-between px-6 pt-5">
          <div>
            <h2 className="font-display text-lg font-semibold">Connect account</h2>
            <p className="text-sm text-muted">Pick a workspace and a platform, then connect.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-card-hover hover:text-fg" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        <div className="mx-6 mt-4 flex gap-1 rounded-lg bg-bg-soft p-1 text-[13px]">
          {STEPS.map((s, i) => (
            <div key={s} className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5",
              i === step ? "bg-card-hover text-fg ring-1 ring-border-strong" : i < step ? "text-volt" : "text-subtle")}>
              {i < step ? <Check className="h-3.5 w-3.5" /> : <span className="tabular-nums">{i + 1}</span>} {s}
            </div>
          ))}
        </div>

        <div className="min-h-[300px] px-6 py-5">
          {step === 0 && (
            <div>
              <h3 className="font-medium">Which workspace?</h3>
              <p className="mt-0.5 text-sm text-muted">Workspaces group Pages by client or brand. New Pages from this connection go there.</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {workspaces.map((w) => (
                  <button key={w.id} onClick={() => { setWsId(w.id); setCreating(false); }}
                    className={cn("flex items-center gap-3 rounded-xl border p-3 text-left text-sm transition",
                      !creating && wsId === w.id ? "border-volt/60 bg-volt/5" : "border-border hover:border-border-strong")}>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-[#0e0f14]" style={{ background: w.color }}>{w.name[0]?.toUpperCase()}</span>
                    <span className="flex-1 truncate">{w.name}</span>
                    {!creating && wsId === w.id && <Check className="h-4 w-4 text-volt" />}
                  </button>
                ))}
                <button onClick={() => setCreating(true)}
                  className={cn("flex items-center gap-3 rounded-xl border border-dashed p-3 text-left text-sm transition",
                    creating ? "border-volt/60 bg-volt/5" : "border-border-strong text-muted hover:text-fg")}>
                  <Plus className="h-4 w-4" /> New workspace
                </button>
                <button onClick={() => { setWsId(null); setCreating(false); }}
                  className={cn("flex items-center gap-3 rounded-xl border p-3 text-left text-sm transition",
                    !creating && wsId === null ? "border-volt/60 bg-volt/5" : "border-border text-muted hover:text-fg")}>
                  No workspace for now
                </button>
              </div>
              {creating && (
                <Field label="Workspace name" className="mt-4">
                  <Input autoFocus value={newWs} onChange={(e) => setNewWs(e.target.value)} placeholder="e.g. SleepPod or Client name" />
                </Field>
              )}
            </div>
          )}

          {step === 1 && (
            <div>
              <h3 className="font-medium">Which platform?</h3>
              <p className="mt-0.5 text-sm text-muted">Instagram can connect on its own, without a Facebook Page.</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {PLATFORMS.map((p) => {
                  const Icon = p.icon;
                  return (
                    <button key={p.id} disabled={!!p.soon} onClick={() => setPlatform(p.id)}
                      className={cn("relative rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                        platform === p.id ? "border-volt/60 bg-volt/5" : "border-border hover:border-border-strong")}>
                      <Icon className={cn("h-5 w-5", p.color)} />
                      <div className="mt-3 flex items-center justify-between">
                        <span className="font-medium">{p.label}</span>
                        {p.soon ? <span className="rounded-md border border-border px-1.5 py-0.5 text-[11px] text-subtle">{p.soon}</span>
                          : platform === p.id ? <Check className="h-4 w-4 text-volt" /> : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <div className="flex items-center gap-3">
                <div className="rounded-xl border border-border bg-bg-soft p-2.5"><chosen.icon className={cn("h-5 w-5", chosen.color)} /></div>
                <div>
                  <h3 className="font-medium">Connect {chosen.label}</h3>
                  <p className="text-sm text-muted">{wsName ? <>Pages go to <span className="text-fg">{wsName}</span>.</> : "Pages won't be in a workspace yet."}</p>
                </div>
              </div>
              {platform === "instagram" && (
                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                  {([["instagram", "Instagram login", "No Facebook Page needed"], ["facebook", "Facebook login", "For accounts linked to a Page"]] as const).map(([id, title, text]) => (
                    <button key={id} onClick={() => setIgVia(id)} aria-pressed={igVia === id}
                      className={cn("rounded-xl border p-3 text-left text-sm transition", igVia === id ? "border-volt/60 bg-volt/5" : "border-border hover:border-border-strong")}>
                      <span className="flex items-center justify-between font-medium">{title}{igVia === id && <Check className="h-4 w-4 text-volt" />}</span>
                      <span className="mt-0.5 block text-[13px] text-muted">{text}</span>
                    </button>
                  ))}
                </div>
              )}
              <ol className="mt-5 space-y-3 text-sm text-muted">
                <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card-hover text-[11px] text-fg">1</span>
                  {direct ? "You log in with Instagram on Meta's page and allow access." : <>You log in with Facebook and pick the Pages {platform === "instagram" ? "linked to your Instagram accounts" : "you want to post to"}.</>} No password is stored.</li>
                {platform === "instagram" && (
                  <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card-hover text-[11px] text-fg">2</span>
                    {direct ? "It must be a Business or Creator account that accepted the app's Instagram Tester invite." : "The Instagram account must be a Business or Creator account linked to a Facebook Page."}</li>
                )}
                <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card-hover text-[11px] text-fg">{platform === "instagram" ? 3 : 2}</span>
                  {direct ? "The account" : "Every Page and Instagram account you allow"} shows up in Pages, ready to schedule.</li>
              </ol>
              <Field label="Label (optional)" hint="e.g. Client A" className="mt-5">
                <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={direct ? "Whose Instagram is this?" : "Whose Facebook is this?"} />
              </Field>
              {!ready && (
                <p className="mt-4 rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-sm text-warn">
                  {direct ? "Instagram" : "Facebook"} login isn&apos;t configured on this server yet (Meta app keys missing).
                </p>
              )}
            </div>
          )}
          {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        </div>

        <div className="flex flex-wrap-reverse items-center justify-between gap-3 border-t border-border px-6 py-4 max-sm:px-4">
          <Link href="/pages?add=1" onClick={onClose} className="text-sm text-muted hover:text-fg">Add a Page manually</Link>
          <div className="flex gap-2">
            {step > 0 && <Button variant="secondary" onClick={() => setStep((s) => s - 1)}><ArrowLeft className="h-4 w-4" /> Back</Button>}
            {step < 2 ? (
              <Button variant="primary" disabled={busy || (step === 0 && creating && !newWs.trim()) || (step === 1 && !!chosen.soon)} onClick={next}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <a href={ready ? connectUrl() : undefined} aria-disabled={!ready}
                className={buttonClass({ variant: "primary" }, !ready ? "pointer-events-none opacity-50" : "")}>
                {direct ? <><InstagramIcon className="h-4 w-4" /> Continue with Instagram</> : <><FacebookIcon className="h-4 w-4" /> Continue with Facebook</>}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
