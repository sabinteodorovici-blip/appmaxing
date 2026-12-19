"use client";
import { useState } from "react";
import { Input } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";

export function LoginForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      window.location.href = next;
      return;
    }
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setError(data.error ?? "Nu am putut intra");
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-3">
      <Input type="password" autoFocus autoComplete="current-password" placeholder="Parola" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <div className="text-sm text-danger">{error}</div>}
      <button type="submit" disabled={busy || !password} className={buttonClass({ variant: "primary" }, "w-full justify-center")}>
        {busy ? "Verific..." : "Intra"}
      </button>
    </form>
  );
}
