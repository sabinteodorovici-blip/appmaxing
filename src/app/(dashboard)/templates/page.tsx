import Link from "next/link";
import { PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NewTemplateButton, DuplicateTemplateButton } from "@/components/templates/template-card-actions";
import { TemplateSwatch } from "@/components/templates/template-swatch";
import { listTemplates } from "@/server/services/templates";
import { listVideos } from "@/server/services/videos";
import { fileUrl } from "@/server/config";

export const metadata = { title: "Template-uri" };

export default async function TemplatesPage() {
  const [templates, videos] = await Promise.all([listTemplates(), listVideos()]);
  const sample = videos.find((v) => v.thumbPath);
  return (
    <>
      <PageHeader title="Template-uri" subtitle="Aspectul reutilizabil: hook, subtitrari, logo, crop, variatie si export." action={<NewTemplateButton />} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {templates.map((t) => (
          <Link key={t.id} href={`/templates/${t.id}`} className="group rounded-xl border border-border bg-card/70 p-4 transition hover:border-border-strong hover:bg-card-hover">
            <div className="flex justify-center"><TemplateSwatch spec={t.spec} thumbUrl={sample ? fileUrl(sample.thumbPath) : null} /></div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-medium group-hover:text-volt">{t.name}</div>
                <div className="mt-1 flex gap-1">
                  {t.isDefault && <Badge tone="volt">Implicit</Badge>}
                  <Badge>{t.spec.hook.font}</Badge>
                  <Badge>{t.spec.crop.mode === "blurpad" ? "Blur-pad" : "Crop"}</Badge>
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
