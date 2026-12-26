import { CheckCircle2, CircleAlert, Users } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { PagesTable, RemovedPagesNote } from "@/components/pages/pages-table";
import { countRemovedPages } from "@/server/services/pages";
import { AddPageButton } from "@/components/pages/page-settings";
import { ConnectCta, ParamSelect, ResyncButton } from "@/components/analytics/actions";
import { pageStats } from "@/server/services/analytics";
import { vaultUnlocked } from "@/server/vault";
import { me } from "@/server/services/users";
import { listTemplates } from "@/server/services/templates";
import { listWorkspaces } from "@/server/services/workspaces";
import { listClients } from "@/server/services/clients";
import { FreshAccounts } from "@/components/ai-influencer/mark";
import { freshAccounts } from "@/server/services/ai-influencer";
import { compact } from "@/lib/utils";

export const metadata = { title: "Pages" };

export default async function PagesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const days = [7, 14, 30].includes(Number(sp.days)) ? Number(sp.days) : 7;
  const [pages, templates, workspaces, clients] = await Promise.all([pageStats({ days }), listTemplates(), listWorkspaces(), listClients()]);
  const followers = pages.reduce((a, p) => a + (p.followers ?? 0), 0);
  const attention = pages.filter((p) => p.attention).length;
  const wsUsed = new Set(pages.map((p) => p.workspaceId).filter(Boolean)).size;
  const opts = { templates: templates.map((t) => ({ id: t.id, name: t.name, workspaceIds: t.workspaceIds })), workspaces: workspaces.map((w) => ({ id: w.id, name: w.name })) };
  return (
    <>
      <PageHeader
        title="Pages"
        subtitle={`${pages.length} Pages across ${wsUsed} workspaces with ${compact(followers)} followers. ${attention} need attention.`}
        action={<>
          <ParamSelect name="days" value={String(days)} options={[{ value: "7", label: "Last 7 days" }, { value: "14", label: "Last 14 days" }, { value: "30", label: "Last 30 days" }]} className="h-8 w-auto text-[13px]" />
          <ResyncButton />
          <AddPageButton key={sp.add === "1" ? "add" : "list"} {...opts} openInitially={sp.add === "1"} canHide={await vaultUnlocked() && (await me())?.role === "admin"} />
        </>}
      />
      {sp.ok && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-ok/30 bg-ok/5 px-4 py-3 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
          <div>
            <div className="font-medium">Connected {sp.ok}</div>
            <div className="text-muted">{sp.fb ?? 0} Facebook Pages and {sp.ig ?? 0} Instagram accounts. {sp.created ?? 0} new.</div>
          </div>
        </div>
      )}
      <FreshAccounts accounts={await freshAccounts(sp.fresh)} />
      {sp.error && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {sp.error}
        </div>
      )}
      {pages.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" />} title="No Pages yet"
          text="Connect a Facebook or Instagram account and every Page you allow shows up here with its posts, views and followers."
          action={<ConnectCta />} />
      ) : (
        <PagesTable pages={pages} workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color, clientId: w.clientId }))} clients={clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))} days={days} defaultGroup={sp.group === "1"} />
      )}
      <RemovedPagesNote count={await countRemovedPages()} />
    </>
  );
}
