"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, KeyRound, Link2, RefreshCw, ShieldCheck, Trash2, Upload } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { AiTag } from "@/components/ui/ai-tag";
import { Badge, PlatformBadge } from "@/components/ui/badge";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { InstagramIcon } from "@/components/brand/platform-icons";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/utils";

type Account = {
  id: string; provider: "facebook" | "instagram"; name: string; label: string | null; fbUserId: string; status: string; lastError: string | null;
  tokenExpiresAt: number | null; lastSyncAt: number | null; scopes: string[]; missingScopes: string[];
  facebookPages: number; instagramAccounts: number; expiresSoon: boolean;
};
type Page = {
  id: string; name: string; platform: string; handle: string | null; active: boolean; externalId: string | null;
  metaAccountId: string | null; avatarUrl: string | null; tokenStatus: string; connected: boolean; linkedPageId: string | null; aiInfluencer?: true;
};
type Setup = { configured: boolean; igConfigured: boolean; secretSet: boolean; appId: string | null; redirectUri: string; version: string; scopes: string[] };
type Flash = { ok: string | null; error: string | null; fb: string | null; ig: string | null; created: string | null; linked: string | null };

const TOKEN_LABEL: Record<string, [Parameters<typeof Badge>[0]["tone"], string]> = {
  ok: ["ok", "Connected"],
  none: ["neutral", "Not connected"],
  invalid: ["danger", "Token expired"],
  no_permission: ["warn", "No posting permission"],
  missing: ["danger", "Access lost"],
};

export function TokenBadge({ status }: { status: string }) {
  const [tone, label] = TOKEN_LABEL[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

function loginHref(label?: string, provider: "facebook" | "instagram" = "facebook") {
  const q = new URLSearchParams({ provider, ...(label ? { label } : {}) });
  return `/api/meta/login?${q}`;
}

export function Connections({ flash, setup, accounts, pages, renders }: {
  flash: Flash; setup: Setup; accounts: Account[]; pages: Page[];
  renders: Array<{ id: string; label: string; pageId: string | null }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [manual, setManual] = useState({ open: false, token: "", label: "" });

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
      router.refresh();
    }
  };

  const connected = pages.filter((p) => p.externalId);
  return (
    <div className="space-y-6">
      {flash.ok && (
        <Card className="flex items-start gap-3 border-ok/40 p-4">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
          <div className="text-sm">
            <div className="font-medium">Account connected: {flash.ok}</div>
            <div className="text-muted">
              Found {flash.fb} Facebook Pages and {flash.ig} Instagram accounts. {flash.created} newly added, {flash.linked} linked to Pages you already had.
            </div>
          </div>
        </Card>
      )}
      {flash.error && (
        <Card className="flex items-start gap-3 border-danger/40 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div className="text-sm"><div className="font-medium">The connection failed</div><div className="text-muted">{flash.error}</div></div>
        </Card>
      )}

      {!setup.configured && <SetupSteps setup={setup} />}

      <Card>
        <CardHeader
          title="Connect a Facebook or Instagram account"
          subtitle="Facebook brings in your Pages and the Instagram accounts linked to them. Instagram connects one Business or Creator account on its own, without a Page. Accounts must have a role on the Meta app first (Tester or Instagram Tester)."
        />
        <div className="flex flex-wrap items-end gap-3 p-5">
          <Field label="Label (optional)" hint="e.g. Me, Client A" className="w-64">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Me" />
          </Field>
          <a href={setup.configured ? loginHref(label.trim()) : undefined} aria-disabled={!setup.configured}
            className={buttonClass({ variant: "primary" }, setup.configured ? "" : "pointer-events-none opacity-40")}>
            <Link2 className="h-4 w-4" /> Continue with Facebook
          </a>
          <a href={setup.igConfigured ? loginHref(label.trim(), "instagram") : undefined} aria-disabled={!setup.igConfigured}
            className={buttonClass({ variant: "secondary" }, setup.igConfigured ? "" : "pointer-events-none opacity-40")}>
            <InstagramIcon className="h-4 w-4" /> Continue with Instagram
          </a>
          <Button variant="ghost" size="sm" onClick={() => setManual({ ...manual, open: !manual.open })}>
            <KeyRound className="h-3.5 w-3.5" /> I already have a token
          </Button>
        </div>
        {manual.open && (
          <div className="grid gap-3 border-t border-border p-5 sm:grid-cols-[1fr_200px_auto] sm:items-end">
            <Field label="User access token" hint="from Graph API Explorer, with the permissions below">
              <Input value={manual.token} onChange={(e) => setManual({ ...manual, token: e.target.value })} placeholder="EAAB..." className="font-mono" />
            </Field>
            <Field label="Label"><Input value={manual.label} onChange={(e) => setManual({ ...manual, label: e.target.value })} /></Field>
            <Button variant="secondary" disabled={!manual.token.trim() || busy === "manual"}
              onClick={() => run("manual", async () => {
                const r = await api<{ sync: { facebook: number; instagram: number } }>("/api/meta/accounts", { method: "POST", json: { token: manual.token, label: manual.label } });
                toast(`Connected: ${r.sync.facebook} FB Pages, ${r.sync.instagram} IG`);
                setManual({ open: false, token: "", label: "" });
              })}>
              {busy === "manual" ? "Connecting..." : "Connect"}
            </Button>
          </div>
        )}
      </Card>

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold">Connected accounts</h2>
        {accounts.length === 0 ? (
          <EmptyState icon={<Link2 className="h-6 w-6" />} title="No connected accounts" text="After connecting, your Pages show up here and in Pages automatically, ready for renders and publishing." />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {accounts.map((a) => (
              <AccountCard key={a.id} a={a} busy={busy} run={run} toast={toast} />
            ))}
          </div>
        )}
      </section>

      {connected.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-lg font-semibold">Pages and Instagram accounts ({connected.length})</h2>
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-card text-left text-xs text-subtle">
                <tr><th className="px-4 py-3 font-medium">Page</th><th className="px-4 py-3 font-medium">Account</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Active</th></tr>
              </thead>
              <tbody className="divide-y divide-border bg-card/40">
                {connected.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : <div className="h-8 w-8 rounded-full bg-bg-soft" />}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2"><span className="truncate font-medium">{p.name}</span><PlatformBadge platform={p.platform} /></div>
                          {p.aiInfluencer && <AiTag className="my-1" />}
                          <div className="text-xs text-subtle">
                            {p.platform === "instagram" && p.linkedPageId ? `via ${pages.find((x) => x.id === p.linkedPageId)?.name ?? "FB Page"}` : `ID ${p.externalId}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-muted">{accounts.find((a) => a.id === p.metaAccountId)?.label ?? accounts.find((a) => a.id === p.metaAccountId)?.name ?? "-"}</td>
                    <td className="px-4 py-2.5"><TokenBadge status={p.tokenStatus} /></td>
                    <td className="px-4 py-2.5">
                      <Switch checked={p.active} onChange={(active) => run(`act-${p.id}`, async () => { await api(`/api/pages/${p.id}`, { method: "PATCH", json: { active } }); })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-subtle">Only active Pages get variants and posts. Turn off test Pages when you don&apos;t want to use them.</p>
        </section>
      )}

      {connected.some((p) => p.connected) && <TestPublish pages={connected.filter((p) => p.connected)} renders={renders} />}
    </div>
  );
}

function AccountCard({ a, busy, run, toast }: {
  a: Account; busy: string | null; run: (k: string, fn: () => Promise<void>) => Promise<void>; toast: (m: string, t?: "error") => void;
}) {
  const [label, setLabel] = useState(a.label ?? "");
  const expiresSoon = a.expiresSoon;
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium">{a.name}</span>
            {a.status === "ok" ? <Badge tone="ok">Active</Badge> : <Badge tone="danger">Reconnect</Badge>}
            {a.label && <Badge tone="violet">{a.label}</Badge>}
          </div>
          <div className="mt-1 text-xs text-subtle">
            {a.provider === "instagram" ? "Instagram login, no Facebook Page" : `${a.facebookPages} FB Pages · ${a.instagramAccounts} IG`} · synced {a.lastSyncAt ? timeAgo(a.lastSyncAt) : "never"}
          </div>
          <div className={`mt-0.5 text-xs ${expiresSoon ? "text-warn" : "text-subtle"}`}>
            {a.tokenExpiresAt
              ? `Account token valid until ${new Date(a.tokenExpiresAt).toLocaleDateString("en-GB")}${a.provider === "instagram" ? "" : " (Page tokens don't expire)"}`
              : "Token never expires"}
          </div>
          {a.lastError && <div className="mt-1 text-xs text-danger">{a.lastError}</div>}
          {a.missingScopes.length > 0 && (
            <div className="mt-1 text-xs text-warn">Missing permissions: {a.missingScopes.join(", ")}. Reconnect and tick everything.</div>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== (a.label ?? "") && run(`lbl-${a.id}`, async () => { await api(`/api/meta/accounts/${a.id}`, { method: "PATCH", json: { label } }); })}
          placeholder="Label" className="h-8 w-32 text-xs" />
        <Button size="sm" variant="secondary" disabled={busy === `sync-${a.id}`}
          onClick={() => run(`sync-${a.id}`, async () => {
            const r = await api<{ facebook: number; instagram: number; created: number; lost: number }>(`/api/meta/accounts/${a.id}/sync`, { method: "POST" });
            toast(`${r.facebook} FB Pages, ${r.instagram} IG${r.created ? `, ${r.created} new` : ""}${r.lost ? `, ${r.lost} without access` : ""}`);
          })}>
          <RefreshCw className="h-3.5 w-3.5" /> Sync
        </Button>
        <Button size="sm" variant="ghost" disabled={busy === `chk-${a.id}`}
          onClick={() => run(`chk-${a.id}`, async () => {
            const r = await api<{ ok: boolean; message: string }>(`/api/meta/accounts/${a.id}/check`, { method: "POST" });
            toast(r.message, r.ok ? undefined : "error");
          })}>
          <ShieldCheck className="h-3.5 w-3.5" /> Check
        </Button>
        <a href={loginHref(a.label ?? undefined, a.provider)} className={buttonClass({ variant: "ghost", size: "sm" })}><Link2 className="h-3.5 w-3.5" /> Reconnect</a>
        <Button size="icon" variant="ghost" title="Disconnect account (Pages stay, without a token)"
          onClick={() => confirm(`Disconnect ${a.name}? The Pages stay in AppMaxing, but you can no longer publish to them.`) && run(`del-${a.id}`, async () => { await api(`/api/meta/accounts/${a.id}`, { method: "DELETE" }); })}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </Card>
  );
}

function TestPublish({ pages, renders }: { pages: Page[]; renders: Array<{ id: string; label: string; pageId: string | null }> }) {
  const toast = useToast();
  const [d, setD] = useState({ renderId: renders[0]?.id ?? "", pageId: "", caption: "", draft: true });
  const [state, setState] = useState<{ busy: boolean; result: { url?: string | null; page: string; draft: boolean } | null; error: string | null }>({ busy: false, result: null, error: null });
  const render = renders.find((r) => r.id === d.renderId);
  const pageId = d.pageId || render?.pageId || "";
  const page = pages.find((p) => p.id === pageId);
  return (
    <Card>
      <CardHeader title="Test publish" subtitle="Send a finished render to a single Page right now, without scheduling. On Facebook you can send it as a draft (not public), ideal for tests." />
      {renders.length === 0 ? (
        <p className="p-5 text-sm text-muted">No finished renders yet. Render a video in the Editor, then come back here.</p>
      ) : (
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Render">
            <Select value={d.renderId} onChange={(e) => setD({ ...d, renderId: e.target.value, pageId: "" })}>
              {renders.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
          <Field label="Page" hint={render?.pageId ? "default: the Page this variant was made for" : undefined}>
            <Select value={pageId} onChange={(e) => setD({ ...d, pageId: e.target.value })}>
              <option value="">Choose...</option>
              {pages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.platform === "instagram" ? "IG" : "FB"})</option>)}
            </Select>
          </Field>
          <Field label="Caption" className="sm:col-span-2">
            <Textarea rows={3} value={d.caption} onChange={(e) => setD({ ...d, caption: e.target.value })} placeholder="This gadget changed my mornings #gadgets #tiktokmademebuyit" />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <Switch checked={d.draft && page?.platform !== "instagram"} onChange={(draft) => setD({ ...d, draft })}
              label={page?.platform === "instagram" ? "Instagram has no drafts: it publishes directly" : "Draft only on Facebook"} />
            <Button variant="primary" disabled={!pageId || state.busy}
              onClick={async () => {
                setState({ busy: true, result: null, error: null });
                try {
                  const r = await api<{ url?: string | null; page: string; draft: boolean }>("/api/meta/test-publish", { method: "POST", json: { renderId: d.renderId, pageId, caption: d.caption, draft: d.draft } });
                  setState({ busy: false, result: r, error: null });
                  toast(r.draft ? "Draft sent" : "Published");
                } catch (e) {
                  setState({ busy: false, result: null, error: (e as Error).message });
                }
              }}>
              <Upload className="h-4 w-4" /> {state.busy ? "Uploading and processing (up to a few minutes)..." : "Send"}
            </Button>
          </div>
          {state.result && (
            <div className="rounded-lg border border-ok/40 bg-ok/5 p-3 text-sm sm:col-span-2">
              {state.result.draft ? `Draft saved on ${state.result.page}. Find it in Meta Business Suite under Content > Drafts.` : `Published on ${state.result.page}.`}
              {state.result.url && <a href={state.result.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-volt hover:underline">Open <ExternalLink className="h-3 w-3" /></a>}
            </div>
          )}
          {state.error && <div className="rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm text-danger sm:col-span-2">{state.error}</div>}
        </div>
      )}
    </Card>
  );
}

function SetupSteps({ setup }: { setup: Setup }) {
  const toast = useToast();
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Copied"));
  return (
    <Card className="border-warn/40">
      <CardHeader title="One step first: the Meta app" subtitle="AppMaxing needs its own app in Meta for Developers to post on your behalf. Takes about 10 minutes, once." />
      {!setup.secretSet && (
        <p className="mx-5 mt-4 rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm text-danger">
          APPMAXING_SECRET is missing (the key used to encrypt tokens). Run <span className="font-mono">bash scripts/setup-mac.sh</span> again or add a long random value manually.
        </p>
      )}
      <ol className="list-decimal space-y-2 p-5 pl-10 text-sm text-muted">
        <li>Go to <a className="text-volt hover:underline" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps</a> &gt; <b className="text-fg">Create app</b>, type Business, linked to your Business Portfolio.</li>
        <li>Under Use cases add <b className="text-fg">Manage everything on your Page</b> and <b className="text-fg">Manage messaging &amp; content on Instagram</b> (the Facebook Login variant).</li>
        <li>Add the <b className="text-fg">Facebook Login for Business</b> product. Under Valid OAuth Redirect URIs put:
          <button onClick={() => copy(setup.redirectUri)} className="ml-2 inline-flex items-center gap-1 rounded bg-bg-soft px-2 py-0.5 font-mono text-xs text-fg hover:text-volt">{setup.redirectUri} <Copy className="h-3 w-3" /></button>
        </li>
        <li>App settings &gt; Basic: copy the App ID and App secret into <span className="font-mono text-fg">.env.local</span> as <span className="font-mono text-fg">META_APP_ID</span> and <span className="font-mono text-fg">META_APP_SECRET</span>, then restart <span className="font-mono text-fg">pnpm dev</span>.</li>
        <li>App roles &gt; Roles: add other people as <b className="text-fg">Testers</b> (they accept the invite from their account). While the app is in Development mode, only they and you can connect.</li>
      </ol>
      <p className="px-5 pb-5 text-xs text-subtle">Permissions used: {setup.scopes.join(", ")}. Detailed steps are in the README, Meta section.</p>
    </Card>
  );
}
