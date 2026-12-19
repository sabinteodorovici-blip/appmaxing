import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { countUsers, signupNeedsSetupCode } from "@/server/services/users";

export const metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const first = (await countUsers()) === 0;
  const closed = !first && process.env.SIGNUPS_DISABLED === "1";
  return (
    <AuthShell
      title={first ? "Set up AppMaxing" : "Create your account"}
      subtitle={first ? "Create the owner account. You'll be the admin." : "Start free. Connect your Pages and schedule your first week."}
    >
      {closed ? (
        <p className="mt-8 text-center text-sm text-muted">Sign ups are closed right now. Ask the admin for an invite.</p>
      ) : (
        <AuthForm mode="signup" next={safeNext} needsSetupCode={await signupNeedsSetupCode()} firstAccount={first} initialError={error?.slice(0, 300) ?? null} />
      )}
    </AuthShell>
  );
}
