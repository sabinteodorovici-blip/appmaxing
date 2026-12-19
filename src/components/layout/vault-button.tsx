"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, LockOpen } from "lucide-react";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";

/** Lacatul din colt (doar admin): deblocheaza paginile ascunse cu parola secundara. */
export function VaultButton({ unlocked, configured }: { unlocked: boolean; configured: boolean }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const toast = useToast();
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/admin/vault", { method: "POST", json: { password: pw } });
      setPw("");
      setOpen(false);
      toast("Hidden pages unlocked for 12 hours");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={async () => {
          if (unlocked) {
            await api("/api/admin/vault", { method: "DELETE" });
            toast("Hidden pages locked");
            router.refresh();
          } else setOpen((o) => !o);
        }}
        title={unlocked ? "Hidden pages are visible. Click to lock." : "Hidden pages (admin)"}
        className={cn("flex h-8 w-8 items-center justify-center rounded-lg border transition",
          unlocked ? "border-violet/40 bg-violet/15 text-[#b9a8ff]" : "border-border text-subtle hover:bg-card hover:text-fg")}
      >
        {unlocked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-72 rounded-xl border border-border bg-card p-4 shadow-2xl">
          <div className="text-sm font-medium">Hidden pages</div>
          <p className="mt-1 text-xs text-muted">
            {configured ? "Enter the admin password to see and add hidden pages." : "Set ADMIN_VAULT_PASSWORD in the server environment (Vercel) to turn this on."}
          </p>
          {configured && (
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (pw) submit(); }}>
              <Input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" className="h-8" />
              <Button size="sm" variant="primary" disabled={!pw || busy}>Unlock</Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
