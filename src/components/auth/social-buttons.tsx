import { FacebookIcon, GoogleIcon } from "@/components/brand/social-icons";

/** Butoanele "Continue with Google / Facebook" (linkuri simple: fluxul OAuth porneste pe server). */
export function SocialButtons({ mode, next }: { mode: "login" | "signup"; next: string }) {
  const verb = mode === "signup" ? "Sign up" : "Continue";
  const q = new URLSearchParams({ from: mode, ...(next !== "/" ? { next } : {}) }).toString();
  const cls =
    "flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border-strong bg-card text-[15px] font-medium text-fg transition-colors hover:border-fg/30 hover:bg-card-hover";
  return (
    <div className="space-y-3">
      <a href={`/api/auth/oauth/google?${q}`} className={cls}>
        <GoogleIcon className="h-5 w-5" /> {verb} with Google
      </a>
      <a href={`/api/auth/oauth/facebook?${q}`} className={cls}>
        <FacebookIcon className="h-5 w-5" /> {verb} with Facebook
      </a>
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="my-6 flex items-center gap-4 text-xs uppercase tracking-widest text-subtle">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
