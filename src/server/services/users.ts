import crypto from "node:crypto";
import { promisify } from "node:util";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { checkAppPassword, appPassword } from "../auth";
import { currentUid, forgetAdminCache } from "../scope";
import type { OAuthProfile, Provider } from "../oauth/providers";

const { users } = schema;
export type User = typeof users.$inferSelect;
export type PublicUser = Omit<User, "passwordHash"> & { hasPassword: boolean };

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [alg, saltHex, keyHex] = stored.split("$");
  if (alg !== "scrypt" || !saltHex || !keyHex) return false;
  const key = await scrypt(pw, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

export function publicUser(u: User): PublicUser {
  const { passwordHash, ...rest } = u;
  return { ...rest, hasPassword: passwordHash !== "" };
}

export const signupInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().toLowerCase().email("Invalid email").max(200),
  password: z.string().min(8, "Password must have at least 8 characters").max(200),
  setupCode: z.string().max(200).optional(),
});

export async function countUsers() {
  const [r] = await getDb().select({ n: sql<number>`count(*)::int` }).from(users);
  return r?.n ?? 0;
}

function adminEmails() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Datele create inainte de conturi (fara proprietar) trec la primul admin. */
const OWNED_TABLES = ["products", "videos", "templates", "meta_accounts", "pages", "assets", "edits", "renders", "posts", "post_targets", "clients", "workspaces", "text_overlays", "post_descriptions", "page_content"];

export async function claimOrphanData(uid: string) {
  const db = getDb();
  for (const t of OWNED_TABLES) await db.execute(sql.raw(`update "${t}" set owner_id = '${uid.replace(/'/g, "")}' where owner_id is null`));
}

/** Setup-ul initial: e nevoie de setup code doar pentru primul cont, cand APP_PASSWORD e setat. */
export async function signupNeedsSetupCode() {
  return !!appPassword() && (await countUsers()) === 0;
}

export async function signup(raw: z.input<typeof signupInput>) {
  const data = signupInput.parse(raw);
  const db = getDb();
  const first = (await countUsers()) === 0;
  if (first && appPassword() && !checkAppPassword(data.setupCode ?? "")) {
    throw new Error("The setup code is wrong. Use the current app password (APP_PASSWORD) to create the owner account.");
  }
  if (!first && process.env.SIGNUPS_DISABLED === "1") throw new Error("Sign ups are closed.");
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, data.email)).limit(1);
  if (exists) throw new Error("An account with this email already exists. Sign in instead.");
  const id = newId("usr");
  const role = first || adminEmails().includes(data.email) ? "admin" : "user";
  await db.insert(users).values({ id, email: data.email, name: data.name, passwordHash: await hashPassword(data.password), role, lastLoginAt: Date.now() });
  if (role === "admin") forgetAdminCache();
  if (first) await claimOrphanData(id);
  return (await getUser(id))!;
}

export async function login(emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const [u] = await getDb().select().from(users).where(eq(users.email, email)).limit(1);
  if (!u || !(await verifyPassword(password, u.passwordHash))) return null;
  if (u.status !== "active") throw new Error("This account is disabled. Contact the admin.");
  await getDb().update(users).set({ lastLoginAt: Date.now() }).where(eq(users.id, u.id));
  return u;
}

/**
 * Login / inregistrare cu Google sau Facebook.
 * 1) contul deja legat de acel id -> intra; 2) cont existent cu acelasi email confirmat -> il leaga;
 * 3) altfel creeaza un cont nou (fara parola), daca inregistrarile sunt deschise.
 */
export async function socialLogin(provider: Provider, p: OAuthProfile) {
  const db = getDb();
  const col = provider === "google" ? users.googleId : users.facebookId;
  const key = provider === "google" ? "googleId" : "facebookId";
  let [u] = await db.select().from(users).where(eq(col, p.id)).limit(1);
  if (!u && p.email && p.emailVerified) {
    [u] = await db.select().from(users).where(eq(users.email, p.email)).limit(1);
    if (u) await db.update(users).set({ [key]: p.id }).where(eq(users.id, u.id));
  }
  if (u) {
    if (u.status !== "active") throw new Error("This account is disabled. Contact the admin.");
    await db.update(users).set({ lastLoginAt: Date.now(), ...(u.avatarUrl ? {} : { avatarUrl: p.avatarUrl }) }).where(eq(users.id, u.id));
    return { user: u, created: false };
  }
  if ((await countUsers()) === 0) throw new Error("Create the owner account with email and password first.");
  if (process.env.SIGNUPS_DISABLED === "1") throw new Error("Sign ups are closed right now. Ask the admin for an invite.");
  if (!p.email) throw new Error(`Your ${provider === "google" ? "Google" : "Facebook"} account didn't share an email address. Sign up with email instead.`);
  if (!p.emailVerified) throw new Error("Your email address isn't verified with Google yet. Verify it or sign up with email.");
  const id = newId("usr");
  const role = adminEmails().includes(p.email) ? "admin" : "user";
  await db.insert(users).values({ id, email: p.email, name: p.name.slice(0, 80), passwordHash: "", [key]: p.id, avatarUrl: p.avatarUrl, role, lastLoginAt: Date.now() });
  if (role === "admin") forgetAdminCache();
  return { user: (await getUser(id))!, created: true };
}

export async function getUser(id: string) {
  const [u] = await getDb().select().from(users).where(eq(users.id, id)).limit(1);
  return u ?? null;
}

/** Contul logat (pentru UI). null daca sesiunea nu mai corespunde unui cont activ. */
export async function me(): Promise<PublicUser | null> {
  let uid: string | null;
  try {
    uid = await currentUid();
  } catch {
    return null;
  }
  if (!uid) return null;
  const u = await getUser(uid);
  return u && u.status === "active" ? publicUser(u) : null;
}

export async function requireAdmin() {
  const u = await me();
  if (!u || u.role !== "admin") throw Object.assign(new Error("Admins only"), { status: 403 });
  return u;
}

export async function changePassword(uid: string, current: string, next: string) {
  const u = await getUser(uid);
  // Conturile create cu Google/Facebook nu au parola: o pot seta fara cea curenta.
  if (!u || (u.passwordHash !== "" && !(await verifyPassword(current, u.passwordHash)))) throw new Error("Current password is wrong");
  z.string().min(8, "Password must have at least 8 characters").max(200).parse(next);
  await getDb().update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, uid));
}

export async function updateProfile(uid: string, data: { name?: string }) {
  const name = z.string().trim().min(1).max(80).optional().parse(data.name);
  if (name) await getDb().update(users).set({ name }).where(eq(users.id, uid));
  return getUser(uid);
}

/* ------------------------------------------------------------ admin */

const countOf = (table: string) =>
  sql<number>`(select count(*)::int from ${sql.raw(`"${table}"`)} x where x.owner_id = "users"."id")`;

export async function listUsersWithStats() {
  await requireAdmin();
  const rows = await getDb()
    .select({
      user: users,
      pages: countOf("pages"),
      workspaces: countOf("workspaces"),
      videos: countOf("videos"),
      posts: countOf("posts"),
      published: sql<number>`(select count(*)::int from post_targets t where t.owner_id = "users"."id" and t.status = 'published')`,
    })
    .from(users)
    .orderBy(asc(users.createdAt));
  return rows.map((r) => ({ ...publicUser(r.user), pages: r.pages, workspaces: r.workspaces, videos: r.videos, posts: r.posts, published: r.published }));
}

export async function adminUpdateUser(id: string, patch: { role?: "admin" | "user"; status?: "active" | "disabled" }) {
  const admin = await requireAdmin();
  if (id === admin.id && (patch.role === "user" || patch.status === "disabled")) throw new Error("You can't remove your own admin access.");
  const data = z.object({ role: z.enum(["admin", "user"]).optional(), status: z.enum(["active", "disabled"]).optional() }).parse(patch);
  if (Object.keys(data).length) await getDb().update(users).set(data).where(eq(users.id, id));
  forgetAdminCache();
  return getUser(id);
}

/** Sterge contul si toate datele lui. */
export async function adminDeleteUser(id: string) {
  const admin = await requireAdmin();
  if (id === admin.id) throw new Error("You can't delete your own account.");
  const db = getDb();
  // Ordinea conteaza din cauza cheilor straine.
  for (const t of ["post_targets", "posts", "renders", "edits", "videos", "products", "pages", "workspaces", "clients", "meta_accounts", "assets", "templates"]) {
    await db.execute(sql`delete from ${sql.raw(`"${t}"`)} where owner_id = ${id}`);
  }
  await db.delete(users).where(eq(users.id, id));
}

