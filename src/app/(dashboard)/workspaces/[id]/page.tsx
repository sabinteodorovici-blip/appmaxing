import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Users } from "lucide-react";
import { EmptyState } from "@/components/ui/card";
import { Avatar, GoalBar, KpiRow } from "@/components/analytics/bits";
import { ConnectCta, RefreshStatsButton } from "@/components/analytics/actions";
import { PagesTable } from "@/components/pages/pages-table";
import { AddPageButton } from "@/components/pages/page-settings";
import { ClientDot } from "@/components/workspaces/clients";
import { AddPagesToWorkspace, EditWorkspaceButtons } from "@/components/workspaces/workspace-dialogs";
import { pageStats } from "@/server/services/analytics";
import { getWorkspace, listWorkspaces } from "@/server/services/workspaces";
import { listClients } from "@/server/services/clients";
import { vaultUnlocked } from "@/server/vault";
import { me } from "@/server/services/users";
import { listTemplates } from "@/server/services/templates";
import { compact } from "@/lib/utils";

export const metadata = { title: "Workspace" };

export default async function WorkspaceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ws = await getWorkspace(id);
  if (!ws) notFound();
  const [all, workspaces, templates, clients] = await Promise.all([pageStats({ days: 7 }), listWorkspaces(), listTemplates(), listClients()]);
  const client = clients.find((c) => c.id === ws.clientId);
  const pages = all.filter((p) => p.workspaceId === id);
  const others = all.filter((p) => p.workspaceId !== id).map((p) => ({ id: p.id, name: p.name, platform: p.platform, workspaceName: p.workspaceName }));
  const sum = (k: "postedToday" | "goalToday" | "postsInRange" | "viewsInRange") => pages.reduce((a, p) => a + p[k], 0);
  return (
    <>
      <Link href="/workspaces" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> Workspaces</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={ws.name} color={ws.color} className="h-12 w-12 text-base" />
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">{ws.name}</h1>
            {client && <div className="mt-0.5 flex items-center gap-1.5 text-sm"><ClientDot color={client.color} /> {client.name}</div>}
            <p className="text-sm text-muted">{ws.notes || `${pages.length} Pages`}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <EditWorkspaceButtons clients={clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))} workspace={{ id: ws.id, name: ws.name, color: ws.color, notes: ws.notes, productLink: ws.productLink, ctaKeyword: ws.ctaKeyword, clientId: ws.clientId }} />
          <RefreshStatsButton />
          <AddPagesToWorkspace workspaceId={ws.id} pages={others} />
          <AddPageButton templates={templates.map((t) => ({ id: t.id, name: t.name, workspaceIds: t.workspaceIds }))} workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))} defaultWorkspace={ws.id} canHide={await vaultUnlocked() && (await me())?.role === "admin"} />
          <ConnectCta workspaceId={ws.id} />
        </div>
      </div>
      <KpiRow items={[
        { label: "Today", value: <GoalBar done={sum("postedToday")} goal={sum("goalToday")} className="mt-2" />, hint: "posts done of today's goal" },
        { label: "Posts this week", value: sum("postsInRange"), hint: "last 7 days" },
        { label: "Views this week", value: compact(sum("viewsInRange")), hint: "on posts published in the last 7 days" },
        { label: "Followers", value: compact(pages.reduce((a, p) => a + (p.followers ?? 0), 0)), hint: `${pages.filter((p) => p.connected).length} connected Pages` },
        { label: "Need attention", value: pages.filter((p) => p.attention).length, hint: "disconnected or nothing scheduled" },
      ]} />
      <div className="mt-6">
        {pages.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title="No Pages in this workspace"
            text="Connect an account into this workspace, or add Pages you already have."
            action={<ConnectCta workspaceId={ws.id} />} />
        ) : (
          <PagesTable pages={pages} workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color }))} hideWorkspace />
        )}
      </div>
    </>
  );
}
