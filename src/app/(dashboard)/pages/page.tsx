import { PageHeader } from "@/components/ui/card";
import { PagesManager } from "@/components/templates/pages-manager";
import { listPages } from "@/server/services/pages";
import { listTemplates } from "@/server/services/templates";

export const metadata = { title: "Pagini" };

export default async function PagesPage() {
  const [pages, templates] = await Promise.all([listPages(), listTemplates()]);
  return (
    <>
      <PageHeader title="Pagini" subtitle={`${pages.filter((p) => p.active).length} active · fiecare primeste o varianta unica a fiecarui video. Conectarea cu Meta vine in pasul urmator.`} />
      <PagesManager pages={pages} templates={templates.map((t) => ({ id: t.id, name: t.name }))} />
    </>
  );
}
