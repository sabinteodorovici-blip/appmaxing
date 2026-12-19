import { Sidebar } from "@/components/layout/sidebar";
import { config } from "@/server/config";
import { JobsIndicator } from "@/components/layout/jobs-indicator";
import { ToastProvider } from "@/components/ui/toast";

export const dynamic = "force-dynamic";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="flex min-h-screen">
        <Sidebar cloud={config.storageDriver === "s3"} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-end gap-4 border-b border-border bg-bg/70 px-6 backdrop-blur">
            <JobsIndicator />
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-violet/20 text-xs font-semibold text-[#b9a8ff] ring-1 ring-violet/30">
              S
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-8">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
