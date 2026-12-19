import { LoginForm } from "./login-form";
import { Logo } from "@/components/brand/logo";

export const metadata = { title: "Autentificare" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card/70 p-8">
        <Logo />
        <p className="mt-4 text-sm text-muted">Introdu parola ca sa intri in AppMaxing.</p>
        <LoginForm next={safeNext} />
      </div>
    </div>
  );
}
