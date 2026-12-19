import Link from "next/link";
import { PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NewTemplateButton, DuplicateTemplateButton } from "@/components/templates/template-card-actions";
import { TemplateSwatch } from "@/components/templates/template-swatch";
import { listTemplates } from "@/server/services/templates";
import { listVideos } from "@/server/services/videos";
import { fileUrl } from "@/server/config";
import { listWorkspaces } from "@/server/services/workspaces";
import { templateAllowed } from "@/server/services/templates";
import { ParamSelect } from "@/components/analytics/actions";

export const metadata = { title: "Templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [all, videos, workspaces] = await Promise.all([listTemplates(), listVideos(), listWorkspaces()]);
  const ws = workspaces.find((w) => w.id === sp.ws) ?? null;
  const wsName = new Map(workspaces.map((w) => [w.id, w.name]));
  const templates = ws ? all.filter((t) => templateAllowed(t, ws.id)) : all;
  const sample = videos.find((v) => v.thumbPath);
  return (
    <>
      <PageHeader title="Templates"
        subtitle={ws ? `${templates.length} templates allowed in ${ws.name}. Pick the workspaces of a template in its Workspaces tab.` : "The reusable look: hook, captions, logo, crop, variation and export. Each one can be limited to some workspaces."}
        action={<>
          <ParamSelect name="ws" value={ws?.id ?? ""} className="h-9 w-auto min-w-44 text-[13px]"
            options={[{ value: "", label: "All workspaces" }, ...workspaces.map((w) => ({ value: w.id, label: w.name }))]} />
          <NewTemplateButton />
        </>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {templates.map((t) => (
          <Link key={t.id} href={`/templates/${t.id}`} className="group rounded-xl border border-border bg-card/70 p-4 transition hover:border-border-strong hover:bg-card-hover">
            <div className="flex justify-center"><TemplateSwatch spec={t.spec} thumbUrl={sample ? fileUrl(sample.thumbPath) : null} /></div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-medium group-hover:text-volt">{t.name}</div>
                <div className="mt-1 flex gap-1">
                  {t.isDefault && <Badge tone="volt">Default</Badge>}
                  <Badge>{t.spec.hook.font}</Badge>
                  <Badge>{t.spec.crop.mode === "blurpad" ? "Blur-pad" : "Crop"}</Badge>
                </div>
                <div className="mt-1.5 truncate text-xs text-subtle">
                  {t.workspaceIds.length ? t.workspaceIds.map((id) => wsName.get(id)).filter(Boolean).join(", ") : "All workspaces"}
                </div>
              </div>
              <DuplicateTemplateButton id={t.id} />
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
