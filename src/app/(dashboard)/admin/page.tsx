import { nowMs } from "@/lib/utils";
import { notFound } from "next/navigation";
import { PageHeader, Stat } from "@/components/ui/card";
import { UsersTable } from "@/components/admin/users-table";
import { listUsersWithStats, me } from "@/server/services/users";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const user = await me();
  if (!user || user.role !== "admin") notFound();
  const users = await listUsersWithStats();
  const weekAgo = nowMs() - 7 * 86_400_000;
  return (
    <>
      <PageHeader title="Admin" subtitle="Everyone who has an account. Each account only sees its own workspaces, Pages, videos and posts." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Accounts" value={users.length} hint={`${users.filter((u) => u.createdAt >= weekAgo).length} new this week`} />
        <Stat label="Active this week" value={users.filter((u) => (u.lastLoginAt ?? 0) >= weekAgo).length} />
        <Stat label="Pages" value={users.reduce((a, u) => a + u.pages, 0)} />
        <Stat label="Posts published" value={users.reduce((a, u) => a + u.published, 0)} accent />
      </div>
      <UsersTable users={users} meId={user.id} />
      <p className="mt-4 text-xs text-subtle">
        To close sign ups set SIGNUPS_DISABLED=1 in Vercel. Emails listed in ADMIN_EMAILS become admins when they sign up.
      </p>
    </>
  );
}
