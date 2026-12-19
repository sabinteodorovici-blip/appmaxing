import { PageHeader } from "@/components/ui/card";
import { PagesManager } from "@/components/templates/pages-manager";
import { listPages, publicPage } from "@/server/services/pages";
import { listTemplates } from "@/server/services/templates";

export const metadata = { title: "Pagini" };

export default async function PagesPage() {
  const [rows, templates] = await Promise.all([listPages(), listTemplates()]);
  const pages = rows.map(publicPage);
  return (
    <>
      <PageHeader title="Pagini" subtitle={`${pages.filter((p) => p.active).length} active · fiecare primeste o varianta unica a fiecarui video. Paginile Facebook si Instagram se adauga automat din Conectari Meta.`} />
      <PagesManager pages={pages} templates={templates.map((t) => ({ id: t.id, name: t.name }))} />
    </>
  );
}
