import { PageHeader } from "@/components/ui/card";
import { AllRenders } from "@/components/editor/all-renders";
import { listRenders } from "@/server/services/renders";

export const metadata = { title: "Randari" };

export default async function RendersPage() {
  const initial = await listRenders({ limit: 300 });
  return (
    <>
      <PageHeader title="Randari" subtitle="Coada de randare si fisierele finale. Fisierele se descarca de aici." />
      <AllRenders initial={initial} />
    </>
  );
}
