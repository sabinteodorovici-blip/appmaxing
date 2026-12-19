"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, KeyRound, Link2, RefreshCw, ShieldCheck, Trash2, Upload } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge, PlatformBadge } from "@/components/ui/badge";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/utils";

type Account = {
  id: string; name: string; label: string | null; fbUserId: string; status: string; lastError: string | null;
  tokenExpiresAt: number | null; lastSyncAt: number | null; scopes: string[]; missingScopes: string[];
  facebookPages: number; instagramAccounts: number; expiresSoon: boolean;
};
type Page = {
  id: string; name: string; platform: string; handle: string | null; active: boolean; externalId: string | null;
  metaAccountId: string | null; avatarUrl: string | null; tokenStatus: string; connected: boolean; linkedPageId: string | null;
};
type Setup = { configured: boolean; secretSet: boolean; appId: string | null; redirectUri: string; version: string; scopes: string[] };
type Flash = { ok: string | null; error: string | null; fb: string | null; ig: string | null; created: string | null; linked: string | null };

const TOKEN_LABEL: Record<string, [Parameters<typeof Badge>[0]["tone"], string]> = {
  ok: ["ok", "Conectata"],
  none: ["neutral", "Neconectata"],
  invalid: ["danger", "Token expirat"],
  no_permission: ["warn", "Fara drept de postare"],
  missing: ["danger", "Acces pierdut"],
};

export function TokenBadge({ status }: { status: string }) {
  const [tone, label] = TOKEN_LABEL[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

function loginHref(label?: string) {
  return `/api/meta/login${label ? `?label=${encodeURIComponent(label)}` : ""}`;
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
            <div className="font-medium">Cont conectat: {flash.ok}</div>
            <div className="text-muted">
              {flash.fb} Pagini Facebook si {flash.ig} conturi Instagram gasite. {flash.created} adaugate nou, {flash.linked} legate de Pagini pe care le aveai deja.
            </div>
          </div>
        </Card>
      )}
      {flash.error && (
        <Card className="flex items-start gap-3 border-danger/40 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div className="text-sm"><div className="font-medium">Conectarea nu a mers</div><div className="text-muted">{flash.error}</div></div>
        </Card>
      )}

      {!setup.configured && <SetupSteps setup={setup} />}

      <Card>
        <CardHeader
          title="Conecteaza un cont Facebook"
          subtitle="Te loghezi cu Facebook si bifezi toate Paginile (si conturile Instagram legate). Pentru familie: fiecare se logheaza o data din contul lui, dupa ce l-ai adaugat ca Tester in app-ul Meta."
        />
        <div className="flex flex-wrap items-end gap-3 p-5">
          <Field label="Eticheta (optional)" hint="ex. Eu, Mama, Tata (tester)" className="w-64">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Eu" />
          </Field>
          <a href={setup.configured ? loginHref(label.trim()) : undefined} aria-disabled={!setup.configured}
            className={buttonClass({ variant: "primary" }, setup.configured ? "" : "pointer-events-none opacity-40")}>
            <Link2 className="h-4 w-4" /> Conecteaza cu Facebook
          </a>
          <Button variant="ghost" size="sm" onClick={() => setManual({ ...manual, open: !manual.open })}>
            <KeyRound className="h-3.5 w-3.5" /> Am deja un token
          </Button>
        </div>
        {manual.open && (
          <div className="grid gap-3 border-t border-border p-5 sm:grid-cols-[1fr_200px_auto] sm:items-end">
            <Field label="User access token" hint="din Graph API Explorer, cu permisiunile de mai jos">
              <Input value={manual.token} onChange={(e) => setManual({ ...manual, token: e.target.value })} placeholder="EAAB..." className="font-mono" />
            </Field>
            <Field label="Eticheta"><Input value={manual.label} onChange={(e) => setManual({ ...manual, label: e.target.value })} /></Field>
            <Button variant="secondary" disabled={!manual.token.trim() || busy === "manual"}
              onClick={() => run("manual", async () => {
                const r = await api<{ sync: { facebook: number; instagram: number } }>("/api/meta/accounts", { method: "POST", json: { token: manual.token, label: manual.label } });
                toast(`Conectat: ${r.sync.facebook} Pagini FB, ${r.sync.instagram} IG`);
                setManual({ open: false, token: "", label: "" });
              })}>
              {busy === "manual" ? "Se conecteaza..." : "Conecteaza"}
            </Button>
          </div>
        )}
      </Card>

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold">Conturi conectate</h2>
        {accounts.length === 0 ? (
          <EmptyState icon={<Link2 className="h-6 w-6" />} title="Niciun cont conectat" text="Dupa conectare, Paginile tale apar automat aici si in sectiunea Pagini, gata de randari si publicare." />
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
          <h2 className="mb-3 font-display text-lg font-semibold">Pagini si conturi Instagram ({connected.length})</h2>
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-card text-left text-xs text-subtle">
                <tr><th className="px-4 py-3 font-medium">Pagina</th><th className="px-4 py-3 font-medium">Cont</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Activa</th></tr>
              </thead>
              <tbody className="divide-y divide-border bg-card/40">
                {connected.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : <div className="h-8 w-8 rounded-full bg-bg-soft" />}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2"><span className="truncate font-medium">{p.name}</span><PlatformBadge platform={p.platform} /></div>
                          <div className="text-xs text-subtle">
                            {p.platform === "instagram" && p.linkedPageId ? `prin ${pages.find((x) => x.id === p.linkedPageId)?.name ?? "Pagina FB"}` : `ID ${p.externalId}`}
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
          <p className="mt-2 text-xs text-subtle">Doar Paginile active primesc variante la &bdquo;Genereaza pentru N Pagini&rdquo;. Dezactiveaza Paginile de test ale familiei cand nu vrei sa le folosesti.</p>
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
            {a.status === "ok" ? <Badge tone="ok">Activ</Badge> : <Badge tone="danger">Reconecteaza</Badge>}
            {a.label && <Badge tone="violet">{a.label}</Badge>}
          </div>
          <div className="mt-1 text-xs text-subtle">
            {a.facebookPages} Pagini FB · {a.instagramAccounts} IG · sincronizat {a.lastSyncAt ? timeAgo(a.lastSyncAt) : "niciodata"}
          </div>
          <div className={`mt-0.5 text-xs ${expiresSoon ? "text-warn" : "text-subtle"}`}>
            {a.tokenExpiresAt
              ? `Token cont valabil pana pe ${new Date(a.tokenExpiresAt).toLocaleDateString("ro-RO")} (token-urile Paginilor nu expira)`
              : "Token fara expirare"}
          </div>
          {a.lastError && <div className="mt-1 text-xs text-danger">{a.lastError}</div>}
          {a.missingScopes.length > 0 && (
            <div className="mt-1 text-xs text-warn">Permisiuni lipsa: {a.missingScopes.join(", ")}. Reconecteaza si bifeaza tot.</div>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== (a.label ?? "") && run(`lbl-${a.id}`, async () => { await api(`/api/meta/accounts/${a.id}`, { method: "PATCH", json: { label } }); })}
          placeholder="Eticheta" className="h-8 w-32 text-xs" />
        <Button size="sm" variant="secondary" disabled={busy === `sync-${a.id}`}
          onClick={() => run(`sync-${a.id}`, async () => {
            const r = await api<{ facebook: number; instagram: number; created: number; lost: number }>(`/api/meta/accounts/${a.id}/sync`, { method: "POST" });
            toast(`${r.facebook} Pagini FB, ${r.instagram} IG${r.created ? `, ${r.created} noi` : ""}${r.lost ? `, ${r.lost} fara acces` : ""}`);
          })}>
          <RefreshCw className="h-3.5 w-3.5" /> Sincronizeaza
        </Button>
        <Button size="sm" variant="ghost" disabled={busy === `chk-${a.id}`}
          onClick={() => run(`chk-${a.id}`, async () => {
            const r = await api<{ ok: boolean; message: string }>(`/api/meta/accounts/${a.id}/check`, { method: "POST" });
            toast(r.message, r.ok ? undefined : "error");
          })}>
          <ShieldCheck className="h-3.5 w-3.5" /> Verifica
        </Button>
        <a href={loginHref(a.label ?? undefined)} className={buttonClass({ variant: "ghost", size: "sm" })}><Link2 className="h-3.5 w-3.5" /> Reconecteaza</a>
        <Button size="icon" variant="ghost" title="Deconecteaza contul (Paginile raman, fara token)"
          onClick={() => confirm(`Deconectezi contul ${a.name}? Paginile raman in AppMaxing, dar nu se mai poate publica pe ele.`) && run(`del-${a.id}`, async () => { await api(`/api/meta/accounts/${a.id}`, { method: "DELETE" }); })}>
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
      <CardHeader title="Publicare de test" subtitle="Trimite o randare gata pe o singura Pagina, acum, fara programare. Pe Facebook poti trimite ca ciorna (nu apare public), ideal pentru testele pe Paginile familiei." />
      {renders.length === 0 ? (
        <p className="p-5 text-sm text-muted">Nu ai nicio randare gata. Randeaza un video din Editor, apoi revino aici.</p>
      ) : (
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Randare">
            <Select value={d.renderId} onChange={(e) => setD({ ...d, renderId: e.target.value, pageId: "" })}>
              {renders.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
          <Field label="Pagina" hint={render?.pageId ? "implicit: Pagina pentru care e facuta varianta" : undefined}>
            <Select value={pageId} onChange={(e) => setD({ ...d, pageId: e.target.value })}>
              <option value="">Alege...</option>
              {pages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.platform === "instagram" ? "IG" : "FB"})</option>)}
            </Select>
          </Field>
          <Field label="Descriere" className="sm:col-span-2">
            <Textarea rows={3} value={d.caption} onChange={(e) => setD({ ...d, caption: e.target.value })} placeholder="This gadget changed my mornings #gadgets #tiktokmademebuyit" />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <Switch checked={d.draft && page?.platform !== "instagram"} onChange={(draft) => setD({ ...d, draft })}
              label={page?.platform === "instagram" ? "Instagram nu are ciorne: se publica direct" : "Doar ciorna pe Facebook"} />
            <Button variant="primary" disabled={!pageId || state.busy}
              onClick={async () => {
                setState({ busy: true, result: null, error: null });
                try {
                  const r = await api<{ url?: string | null; page: string; draft: boolean }>("/api/meta/test-publish", { method: "POST", json: { renderId: d.renderId, pageId, caption: d.caption, draft: d.draft } });
                  setState({ busy: false, result: r, error: null });
                  toast(r.draft ? "Ciorna trimisa" : "Publicat");
                } catch (e) {
                  setState({ busy: false, result: null, error: (e as Error).message });
                }
              }}>
              <Upload className="h-4 w-4" /> {state.busy ? "Se urca si se proceseaza (pana la cateva minute)..." : "Trimite"}
            </Button>
          </div>
          {state.result && (
            <div className="rounded-lg border border-ok/40 bg-ok/5 p-3 text-sm sm:col-span-2">
              {state.result.draft ? `Ciorna salvata pe ${state.result.page}. O gasesti in Meta Business Suite, la Continut > Ciorne.` : `Publicat pe ${state.result.page}.`}
              {state.result.url && <a href={state.result.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-volt hover:underline">Deschide <ExternalLink className="h-3 w-3" /></a>}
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
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Copiat"));
  return (
    <Card className="border-warn/40">
      <CardHeader title="Un singur pas inainte: app-ul Meta" subtitle="AppMaxing are nevoie de propriul app in Meta for Developers ca sa poata posta in numele tau. Dureaza ~10 minute, o singura data." />
      {!setup.secretSet && (
        <p className="mx-5 mt-4 rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm text-danger">
          Lipseste APPMAXING_SECRET din .env.local (cheia cu care se cripteaza token-urile). Ruleaza din nou <span className="font-mono">bash scripts/setup-mac.sh</span> sau adauga manual o valoare lunga si aleatorie.
        </p>
      )}
      <ol className="list-decimal space-y-2 p-5 pl-10 text-sm text-muted">
        <li>Intra pe <a className="text-volt hover:underline" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps</a> &gt; <b className="text-fg">Create app</b>, tip Business, legat de Business Portfolio-ul tau.</li>
        <li>La Use cases adauga <b className="text-fg">Manage everything on your Page</b> si <b className="text-fg">Manage messaging &amp; content on Instagram</b> (varianta cu Facebook Login).</li>
        <li>Adauga produsul <b className="text-fg">Facebook Login for Business</b>. La Valid OAuth Redirect URIs pune:
          <button onClick={() => copy(setup.redirectUri)} className="ml-2 inline-flex items-center gap-1 rounded bg-bg-soft px-2 py-0.5 font-mono text-xs text-fg hover:text-volt">{setup.redirectUri} <Copy className="h-3 w-3" /></button>
        </li>
        <li>App settings &gt; Basic: copiaza App ID si App secret in <span className="font-mono text-fg">.env.local</span> ca <span className="font-mono text-fg">META_APP_ID</span> si <span className="font-mono text-fg">META_APP_SECRET</span>, apoi reporneste <span className="font-mono text-fg">pnpm dev</span>.</li>
        <li>App roles &gt; Roles: adauga membrii familiei ca <b className="text-fg">Testers</b> (accepta invitatia din contul lor). Cat timp app-ul e in modul Development, doar ei si tu se pot conecta.</li>
      </ol>
      <p className="px-5 pb-5 text-xs text-subtle">Permisiuni folosite: {setup.scopes.join(", ")}. Pasii detaliati sunt in README, sectiunea Meta.</p>
    </Card>
  );
}
