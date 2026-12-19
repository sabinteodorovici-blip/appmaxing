"use client";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { Avatar } from "@/components/analytics/bits";
import { timeAgo } from "@/lib/utils";

type U = { id: string; name: string; email: string; role: string; status: string; createdAt: number; lastLoginAt: number | null; pages: number; workspaces: number; videos: number; posts: number; published: number };

export function UsersTable({ users, meId }: { users: U[]; meId: string }) {
  const router = useRouter();
  const toast = useToast();
  const patch = async (id: string, json: Record<string, string>) => {
    try {
      await api(`/api/admin/users/${id}`, { method: "PATCH", json });
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card/80">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="border-b border-border text-left text-[13px] text-muted">
          <tr>
            <th className="px-4 py-2.5 font-medium">User</th>
            <th className="px-4 py-2.5 font-medium">Role</th>
            <th className="px-4 py-2.5 text-right font-medium">Workspaces</th>
            <th className="px-4 py-2.5 text-right font-medium">Pages</th>
            <th className="px-4 py-2.5 text-right font-medium">Videos</th>
            <th className="px-4 py-2.5 text-right font-medium">Published</th>
            <th className="px-4 py-2.5 font-medium">Joined</th>
            <th className="px-4 py-2.5 font-medium">Last sign in</th>
            <th className="px-4 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {users.map((u) => (
            <tr key={u.id} className={u.status !== "active" ? "opacity-50" : ""}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={u.name} className="h-8 w-8" />
                  <div><div className="font-medium">{u.name}{u.id === meId && <span className="ml-1.5 text-xs text-subtle">(you)</span>}</div><div className="text-xs text-subtle">{u.email}</div></div>
                </div>
              </td>
              <td className="px-4 py-3">
                <Badge tone={u.role === "admin" ? "volt" : "neutral"}>{u.role === "admin" ? "Admin" : "Member"}</Badge>
                {u.status !== "active" && <Badge tone="danger" className="ml-1">Disabled</Badge>}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{u.workspaces}</td>
              <td className="px-4 py-3 text-right tabular-nums">{u.pages}</td>
              <td className="px-4 py-3 text-right tabular-nums">{u.videos}</td>
              <td className="px-4 py-3 text-right tabular-nums">{u.published}</td>
              <td className="px-4 py-3 text-xs text-muted">{new Date(u.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
              <td className="px-4 py-3 text-xs text-muted">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "-"}</td>
              <td className="px-4 py-3">
                {u.id !== meId && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => patch(u.id, { role: u.role === "admin" ? "user" : "admin" })}>{u.role === "admin" ? "Remove admin" : "Make admin"}</Button>
                    <Button size="sm" variant="ghost" onClick={() => patch(u.id, { status: u.status === "active" ? "disabled" : "active" })}>{u.status === "active" ? "Disable" : "Enable"}</Button>
                    <Button size="sm" variant="ghost" className="text-danger" onClick={async () => {
                      if (!confirm(`Delete ${u.email} and all their Pages, videos and posts? This can't be undone.`)) return;
                      try {
                        await api(`/api/admin/users/${u.id}`, { method: "DELETE" });
                        router.refresh();
                      } catch (e) {
                        toast((e as Error).message, "error");
                      }
                    }}>Delete</Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
