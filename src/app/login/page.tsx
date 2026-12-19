import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { countUsers } from "@/server/services/users";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if ((await countUsers()) === 0) redirect("/signup");
  return (
    <AuthShell title="Welcome back" subtitle="Log in to manage your Pages, videos and posts.">
      <AuthForm mode="login" next={safeNext} initialError={error?.slice(0, 300) ?? null} />
    </AuthShell>
  );
}
