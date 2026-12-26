import { PageHeader } from "@/components/ui/card";
import { Connections } from "@/components/meta/connections";
import { listAccounts, META_SCOPES } from "@/server/meta/accounts";
import { listPages, publicPage } from "@/server/services/pages";
import { listRenders } from "@/server/services/renders";
import { FreshAccounts } from "@/components/ai-influencer/mark";
import { freshAccounts } from "@/server/services/ai-influencer";
import { instagramLoginConfigured, metaConfig, metaConfigured } from "@/server/config";

export const metadata = { title: "Connections" };

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const c = metaConfig();
  const pages = (await listPages()).filter((p) => p.platform === "facebook" || p.platform === "instagram").map(publicPage);
  const renders = (await listRenders({ limit: 100 }))
    .filter((r) => r.render.status === "done" && r.render.outputPath)
    .map((r) => ({ id: r.render.id, label: `${r.editName} · ${r.pageName ?? "Master"}`, pageId: r.render.pageId }));
  return (
    <>
      <PageHeader
        title="Connections"
        subtitle="The Facebook and Instagram logins AppMaxing uses to publish Reels. Tokens are stored encrypted and never reach the browser."
      />
      <FreshAccounts accounts={await freshAccounts(sp.fresh)} />
      <Connections
        flash={{ ok: sp.ok ?? null, error: sp.error ?? null, fb: sp.fb ?? null, ig: sp.ig ?? null, created: sp.created ?? null, linked: sp.linked ?? null }}
        setup={{ igConfigured: instagramLoginConfigured() && (process.env.APPMAXING_SECRET?.length ?? 0) >= 16, configured: metaConfigured() && (process.env.APPMAXING_SECRET?.length ?? 0) >= 16, secretSet: (process.env.APPMAXING_SECRET?.length ?? 0) >= 16, appId: c.appId || null, redirectUri: c.redirectUri, version: c.version, scopes: META_SCOPES }}
        accounts={await listAccounts()}
        pages={pages}
        renders={renders}
      />
    </>
  );
}
