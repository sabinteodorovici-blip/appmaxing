"use client";
import { useState } from "react";
import Link from "next/link";
import { Field, Input } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";

export function AuthForm({ mode, next, needsSetupCode = false, firstAccount = false }: { mode: "login" | "signup"; next: string; needsSetupCode?: boolean; firstAccount?: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signup ? { name, email, password, setupCode: setupCode || undefined } : { email, password }),
    });
    if (res.ok) {
      window.location.href = next;
      return;
    }
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setError(data.error ?? "Something went wrong");
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-3">
      {signup && (
        <Field label="Your name">
          <Input autoFocus autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
        </Field>
      )}
      <Field label="Email">
        <Input type="email" autoFocus={!signup} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
      </Field>
      <Field label="Password" hint={signup ? "at least 8 characters" : undefined}>
        <Input type="password" autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {signup && needsSetupCode && (
        <Field label="Setup code" hint="the current app password">
          <Input type="password" value={setupCode} onChange={(e) => setSetupCode(e.target.value)} />
        </Field>
      )}
      {signup && firstAccount && (
        <p className="rounded-lg border border-volt/30 bg-volt/5 px-3 py-2 text-xs text-muted">
          This is the first account, so it becomes the <span className="text-fg">admin</span> and keeps all existing Pages, videos and posts.
        </p>
      )}
      {error && <div className="text-sm text-danger">{error}</div>}
      <button type="submit" disabled={busy || !email || !password || (signup && !name)} className={buttonClass({ variant: "primary" }, "w-full justify-center")}>
        {busy ? "One moment..." : signup ? "Create account" : "Sign in"}
      </button>
      <p className="pt-2 text-center text-sm text-muted">
        {signup ? (
          <>Already have an account? <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-volt hover:underline">Sign in</Link></>
        ) : (
          <>New here? <Link href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-volt hover:underline">Create an account</Link></>
        )}
      </p>
    </form>
  );
}
