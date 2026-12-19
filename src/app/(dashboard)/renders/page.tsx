import { PageHeader } from "@/components/ui/card";
import { AllRenders } from "@/components/editor/all-renders";
import { listRenders } from "@/server/services/renders";

export const metadata = { title: "Randari" };

export default function RendersPage() {
  return (
    <>
      <PageHeader title="Randari" subtitle="Coada de randare si fisierele finale. Fisierele stau in storage/renders." />
      <AllRenders initial={listRenders({ limit: 300 })} />
    </>
  );
}
