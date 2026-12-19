import { PageHeader } from "@/components/ui/card";
import { CalendarView } from "@/components/posts/calendar-view";
import { listPages } from "@/server/services/pages";

export const metadata = { title: "Calendar" };

export default async function CalendarPage() {
  return (
    <>
      <PageHeader title="Calendar" subtitle="Every scheduled and published post, per Page. Click a post for details." />
      <CalendarView pages={(await listPages()).map((p) => ({ id: p.id, name: p.name }))} />
    </>
  );
}
