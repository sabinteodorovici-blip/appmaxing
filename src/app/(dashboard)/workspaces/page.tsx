import Link from "next/link";
import { Layers } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { NewWorkspaceButton } from "@/components/workspaces/workspace-dialogs";
import { WorkspacesTable } from "@/components/workspaces/workspaces-table";
import { ClientsButton } from "@/components/workspaces/clients";
import { listClients } from "@/server/services/clients";
import { workspaceStats } from "@/server/services/analytics";

export const metadata = { title: "Workspaces" };

export default async function WorkspacesPage() {
  const [{ workspaces, unassigned }, clientRows] = await Promise.all([workspaceStats(7), listClients()]);
  const clients = clientRows.map((c) => ({ id: c.id, name: c.name, color: c.color }));
  const pages = workspaces.reduce((a, w) => a + w.pages, 0);
  const behind = workspaces.filter((w) => w.status === "behind" || w.status === "not_started").length;
  return (
    <>
      <PageHeader
        title="Workspaces"
        subtitle={`${workspaces.length} workspaces with ${pages} Pages. ${behind} behind today's goal.`}
        action={<><ClientsButton clients={clients} /><NewWorkspaceButton clients={clients} /></>}
      />
      {unassigned > 0 && workspaces.length > 0 && (
        <div className="mb-4 rounded-xl border border-border bg-card/60 px-4 py-3 text-sm text-muted">
          {unassigned === 1 ? "1 Page is" : `${unassigned} Pages are`} not in a workspace yet. <Link href="/pages?group=1" className="text-volt hover:underline">Open Pages</Link>, select them and use Move to workspace.
        </div>
      )}
      {workspaces.length === 0 ? (
        <EmptyState icon={<Layers className="h-5 w-5" />} title="Create your first workspace"
          text="A workspace groups the Pages of one niche or brand, so you see their posts, views and today's goal together."
          action={<NewWorkspaceButton clients={clients} />} />
      ) : (
        <WorkspacesTable workspaces={workspaces} clients={clients} />
      )}
    </>
  );
}
