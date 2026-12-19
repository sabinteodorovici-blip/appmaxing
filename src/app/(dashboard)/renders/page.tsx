import { PageHeader } from "@/components/ui/card";
import { AllRenders } from "@/components/editor/all-renders";
import { listRenders } from "@/server/services/renders";

export const metadata = { title: "Renders" };

export default async function RendersPage() {
  const initial = await listRenders({ limit: 300 });
  return (
    <>
      <PageHeader title="Renders" subtitle="The render queue and the final files. Download them from here." />
      <AllRenders initial={initial} />
    </>
  );
}
