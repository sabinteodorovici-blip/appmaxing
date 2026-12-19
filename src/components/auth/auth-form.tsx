"use client";
import { useState, type ComponentProps } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { Field, Input } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { OrDivider, SocialButtons } from "./social-buttons";

type Props = { mode: "login" | "signup"; next: string; needsSetupCode?: boolean; firstAccount?: boolean; initialError?: string | null };

export function AuthForm({ mode, next, needsSetupCode = false, firstAccount = false, initialError = null }: Props) {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const mismatch = signup && confirm.length > 0 && confirm !== password;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (signup && password !== confirm) return setError("Passwords don't match");
    setBusy(true);
    setError(null);
    const name = `${first.trim()} ${last.trim()}`.trim();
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

  const nextQ = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  const canSubmit = signup ? first.trim() && email && password.length >= 8 && confirm && !mismatch : email && password;

  return (
    <div className="mt-8">
      {!firstAccount && (
        <>
          <SocialButtons mode={mode} next={next} />
          <OrDivider />
        </>
      )}
      <form onSubmit={submit} className="space-y-4">
        {signup && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="First name">
              <Input className="h-11" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} placeholder="Jane" />
            </Field>
            <Field label="Last name">
              <Input className="h-11" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} placeholder="Doe" />
            </Field>
          </div>
        )}
        <Field label="Email address">
          <Input className="h-11" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </Field>
        <Field label="Password" hint={signup ? "at least 8 characters" : undefined}>
          <PasswordInput autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={signup ? "Create a strong password" : "Your password"} />
        </Field>
        {signup && (
          <Field label="Confirm password" hint={mismatch ? <span className="text-danger">doesn&apos;t match</span> : undefined}>
            <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" />
          </Field>
        )}
        {signup && needsSetupCode && (
          <Field label="Setup code" hint="the current app password">
            <PasswordInput value={setupCode} onChange={(e) => setSetupCode(e.target.value)} />
          </Field>
        )}
        {signup && firstAccount && (
          <p className="rounded-lg border border-volt/30 bg-volt/5 px-3 py-2 text-xs text-muted">
            This is the first account, so it becomes the <span className="text-fg">admin</span> and keeps all existing Pages, videos and posts.
          </p>
        )}
        {signup && (
          <p className="text-xs leading-relaxed text-subtle">
            By signing up you agree to our <Link href="/terms" className="text-violet hover:underline">Terms of Service</Link> and{" "}
            <Link href="/privacy" className="text-violet hover:underline">Privacy Policy</Link>.
          </p>
        )}
        {error && <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>}
        <button type="submit" disabled={busy || !canSubmit} className={buttonClass({ variant: "primary", size: "lg" }, "h-12 w-full justify-center")}>
          {busy ? "One moment..." : signup ? "Create account" : "Sign in"}
        </button>
        <p className="pt-2 text-center text-sm text-muted">
          {signup ? (
            <>Already have an account? <Link href={`/login${nextQ}`} className="font-medium text-volt hover:underline">Log in</Link></>
          ) : (
            <>New to AppMaxing? <Link href={`/signup${nextQ}`} className="font-medium text-volt hover:underline">Create an account</Link></>
          )}
        </p>
      </form>
    </div>
  );
}

function PasswordInput(props: ComponentProps<"input">) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="h-11 pr-11" />
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-subtle hover:text-fg"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
