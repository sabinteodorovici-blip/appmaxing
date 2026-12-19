import { handle, ok, body, err } from "@/server/http";
import { changePassword, me, publicUser, updateProfile } from "@/server/services/users";

export async function GET() {
  return handle(async () => {
    const u = await me();
    return u ? ok(u) : err("Not signed in", 401);
  });
}

/** PATCH { name } sau { currentPassword, newPassword } */
export async function PATCH(req: Request) {
  return handle(async () => {
    const u = await me();
    if (!u) return err("Not signed in", 401);
    const b = await body<{ name?: string; currentPassword?: string; newPassword?: string }>(req);
    if (b.newPassword) await changePassword(u.id, b.currentPassword ?? "", b.newPassword);
    const updated = await updateProfile(u.id, { name: b.name });
    return ok(updated ? publicUser(updated) : null);
  });
}
