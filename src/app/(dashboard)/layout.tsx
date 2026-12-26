import { redirect } from "next/navigation";
import { MobileNav, Sidebar } from "@/components/layout/sidebar";
import { JobsIndicator } from "@/components/layout/jobs-indicator";
import { ConnectAccountButton } from "@/components/connect/connect-account";
import { ToastProvider } from "@/components/ui/toast";
import { me } from "@/server/services/users";
import { listWorkspaces } from "@/server/services/workspaces";
import { instagramLoginConfigured, metaConfigured } from "@/server/config";
import { VaultButton } from "@/components/layout/vault-button";
import { vaultConfigured, vaultUnlocked } from "@/server/vault";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await me();
  if (!user) redirect("/login");
  const workspaces = await listWorkspaces();
  const secretSet = (process.env.APPMAXING_SECRET?.length ?? 0) >= 16;
  const metaReady = metaConfigured() && secretSet;
  return (
    <ToastProvider>
      <div className="flex min-h-screen">
        <Sidebar user={{ name: user.name, email: user.email, role: user.role }} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-bg/70 px-4 backdrop-blur md:justify-end md:gap-4 md:px-6">
            <MobileNav user={{ name: user.name, email: user.email, role: user.role }} />
            <div className="flex min-w-0 items-center justify-end gap-2 md:gap-4">
            <JobsIndicator />
            {user.role === "admin" && <VaultButton unlocked={await vaultUnlocked()} configured={vaultConfigured()} />}
            <ConnectAccountButton workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color }))} metaReady={metaReady} igReady={instagramLoginConfigured() && secretSet} />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 md:px-6 md:py-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
