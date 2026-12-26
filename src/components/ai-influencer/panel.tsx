"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ExternalLink, Eye, Minus, Trash2, Upload } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Segmented, Select, Switch, Textarea } from "@/components/ui/form";
import { api, uploadFile } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { fromLocalInput, toLocalInput } from "@/components/posts/common";
import { toSrt, type AiSettings, type ClipKit } from "@/lib/ai-influencer";
import { cn, compact } from "@/lib/utils";
import type { AiItem, AiState, aiPlan, listSounds } from "@/server/services/ai-influencer";

type Plan = Awaited<ReturnType<typeof aiPlan>>;
type Library = Awaited<ReturnType<typeof listSounds>>;
type Clip = { id: string; title: string };

const STATE: Record<AiState, [Parameters<typeof Badge>[0]["tone"], string]> = {
  waiting: ["neutral", "Counting"],
  missed: ["neutral", "Did not catch on"],
  unverified: ["warn", "Your call"],
  ready: ["volt", "Ready"],
  held: ["warn", "On hold"],
  blocked: ["warn", "Needs you"],
  repeated: ["neutral", "Already reposted"],
  scheduled: ["violet", "In the queue"],
  posted: ["ok", "Reposted"],
  failed: ["danger", "Failed"],
  dismissed: ["neutral", "Skipped"],
};
const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function useAct() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    setBusy(true);
    try {
      await fn();
      if (msg) toast(msg);
      router.refresh();
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { act, busy };
}

/** Tab-ul AI Influencer al unui cont: regulile, sunetele si planul pe fiecare reel. */
export function AiPanel({ plan, library, clips }: { plan: Plan; library: Library; clips: Clip[] }) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      {/* Pe telefon: reguli, reel-uri, sunete. Pe ecran lat regulile si sunetele stau in dreapta. */}
      <div className="contents lg:order-2 lg:block lg:space-y-5">
        <Rules pageId={plan.pageId} settings={plan.settings} />
        <div className="order-2 lg:order-none"><Sounds library={library} /></div>
      </div>
      <div className="order-1 min-w-0 space-y-3 lg:col-span-2">
        {plan.statsError && <div className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">The numbers are old: {plan.statsError}. Nothing is scheduled until the account can be read.</div>}
        {plan.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
            No reels posted since {day(plan.settings.countFrom)}. Move the start date in Rules to include older ones.
          </div>
        ) : plan.items.map((i) => <Reel key={i.externalId} pageId={plan.pageId} item={i} minViews={plan.settings.minViews} library={library} clips={clips} />)}
      </div>
    </div>
  );
}

function Rules({ pageId, settings: s }: { pageId: string; settings: AiSettings }) {
  const { act, busy } = useAct();
  const [views, setViews] = useState(String(s.minViews));
  const [from, setFrom] = useState(() => toLocalInput(s.countFrom || Date.UTC(2020, 0, 1)));
  const save = (json: Partial<AiSettings>, msg: string) => act(() => api(`/api/ai-influencer/pages/${pageId}`, { method: "PATCH", json }), msg);
  const fromMs = fromLocalInput(from);
  const dirty = Number(views) !== s.minViews || (fromMs != null && from !== toLocalInput(s.countFrom || Date.UTC(2020, 0, 1)));
  const steps: Array<[keyof AiSettings & ("mirror" | "montage" | "info" | "sound"), string]> = [
    ["mirror", "Mirror"], ["montage", "New montage"], ["info", "New info on screen"], ["sound", "New background sound"],
  ];
  return (
    <Card>
      <CardHeader title="Rules" subtitle="A reel that catches on is posted again once, 7 days after it went up here." />
      <div className="space-y-5 p-5">
        <div className={cn("rounded-lg border p-3", s.autopilot ? "border-volt/40 bg-volt/5" : "border-border")}>
          <Switch checked={s.autopilot} onChange={(v) => !busy && save({ autopilot: v }, v ? "Autopilot on" : "Autopilot off. Reposts in the queue were canceled.")} label={<span className="font-medium">Repurpose autopilot</span>} />
          <p className="mt-2 text-xs text-muted">{s.autopilot ? "Schedules reels marked Ready by itself, at most one a day. A reel that can't be mirrored yet waits, On hold." : "Off. Views are counted, nothing is scheduled."}</p>
        </div>
        <Field label="Caught on from" hint="views in 7 days">
          <Input type="number" min={1} inputMode="numeric" value={views} onChange={(e) => setViews(e.target.value)} />
        </Field>
        <Field label="Only reels posted after">
          <Input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        {dirty && <Button size="sm" variant="primary" disabled={busy || !(Number(views) >= 1) || fromMs == null} onClick={() => save({ minViews: Math.round(Number(views)), countFrom: fromMs! }, "Saved")}>Save</Button>}
        <div className="space-y-3 border-t border-border pt-4">
          <div className="text-[13px] font-medium">Free changes on each repost</div>
          {steps.map(([k, label]) => <Switch key={k} checked={s[k]} onChange={(v) => !busy && save({ [k]: v }, "Saved")} label={label} />)}
        </div>
        <p className="border-t border-border pt-4 text-xs text-subtle">The AI label is always on. If Meta refuses it, the reel is not published.</p>
      </div>
    </Card>
  );
}

function Sounds({ library }: { library: Library }) {
  const { act, busy } = useAct();
  const add = (kind: "sound" | "voice", file: File | undefined) => file && act(() => uploadFile(`/api/assets?${new URLSearchParams({ kind, filename: file.name })}`, file), "Added");
  const group = (kind: "sound" | "voice", title: string, hint: string, list: Library["sounds"]) => (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="text-[13px] font-medium">{title}</div>
        <label className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[13px] focus-within:outline-2 focus-within:outline-volt hover:bg-card-hover", busy && "pointer-events-none opacity-50")}>
          <Upload className="h-3.5 w-3.5" /> Upload
          <input type="file" accept=".mp3,.m4a,.aac,.wav,.ogg" className="sr-only" onChange={(e) => { add(kind, e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      <p className="mt-1 text-xs text-subtle">{hint}</p>
      <ul className="mt-2 divide-y divide-border">
        {list.map((a) => (
          <li key={a.id} className="flex items-center gap-2 py-1.5 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{a.name}</span>
            <button type="button" aria-label={`Delete ${a.name}`} disabled={busy} onClick={() => confirm(`Delete ${a.name}?`) && act(() => api(`/api/ai-influencer/sounds/${a.id}`, { method: "DELETE" }), "Deleted")}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-subtle hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <Card>
      <CardHeader title="Sounds" subtitle="MP3, M4A, AAC, WAV or OGG, up to 4 MB. Use sounds you have the rights to." />
      <div className="space-y-5 p-5">
        {group("sound", "Backgrounds", "One is picked for each repost, unless the clip has its own.", library.sounds)}
        {group("voice", "Voice tracks", "Only the character's voice from one clip. With it, the old background is removed completely.", library.voices)}
      </div>
    </Card>
  );
}

function Reel({ pageId, item: i, minViews, library, clips }: { pageId: string; item: AiItem; minViews: number; library: Library; clips: Clip[] }) {
  const { act, busy } = useAct();
  const [open, setOpen] = useState(false);
  const [tone, label] = STATE[i.state];
  const send = (json: Record<string, unknown>, msg: string) => act(() => api(`/api/ai-influencer/pages/${pageId}/reels/${encodeURIComponent(i.externalId)}`, { method: "PATCH", json }), msg);
  const active = ["waiting", "ready", "held", "blocked", "unverified", "scheduled"].includes(i.state);
  const linkable = !i.video || i.repost === null;
  return (
    <Card className="overflow-hidden">
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        <div className="aspect-[9/16] w-16 shrink-0 self-start overflow-hidden rounded-lg bg-bg-soft sm:w-20">
          {i.thumbUrl && <img src={i.thumbUrl} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="line-clamp-2 min-w-0 text-sm font-medium">{i.title}</div>
            {i.url && <a href={i.url} target="_blank" rel="noreferrer" aria-label="Open the reel" className="shrink-0 p-1 text-subtle hover:text-fg"><ExternalLink className="h-4 w-4" /></a>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <Badge tone={tone}>{label}</Badge>
            <span className="flex items-center gap-1 tabular-nums"><Eye className="h-3.5 w-3.5" /> <b className="text-fg">{compact(i.views ?? null)}</b> of {compact(minViews)}</span>
            <span>Posted {day(i.publishedAt)}</span>
            {active && <span>Day 7 is {day(i.dueAt)}</span>}
          </div>
          <p className="mt-2 text-[13px] text-muted">{i.note}
            {i.repost?.at && i.state === "scheduled" && <> It goes out {new Date(i.repost.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</>}
            {i.repost?.url && <> <a href={i.repost.url} target="_blank" rel="noreferrer" className="text-volt hover:underline">Open the repost</a>{i.repost.views != null && `, ${compact(i.repost.views)} views`}</>}
          </p>
          {i.missing && i.state !== "held" && i.state !== "blocked" && <p className="mt-1 text-[13px] text-warn">Before day 7 it still needs {i.missing}.</p>}
          <div className="mt-2.5 flex flex-wrap gap-2">
            {(i.state === "unverified" || (i.state === "repeated" && i.verdict !== "missed" && !i.approved)) && <Button size="sm" disabled={busy} onClick={() => send({ action: "approve" }, "Approved")}>Repost anyway</Button>}
            {active && <Button size="sm" variant="ghost" disabled={busy} onClick={() => send({ action: "dismiss" }, "Skipped")}>Skip this reel</Button>}
            {i.state === "dismissed" && <Button size="sm" disabled={busy} onClick={() => send({ action: "restore" }, "Back in the plan")}>Put back</Button>}
          </div>
        </div>
      </div>
      {i.steps.length > 0 && (
        <ul className="grid gap-x-4 gap-y-2 border-t border-border px-4 py-3 text-xs sm:grid-cols-2">
          {i.steps.map((s) => (
            <li key={s.key} className="flex gap-2">
              {s.on ? <Check className="mt-px h-3.5 w-3.5 shrink-0 text-ok" aria-label="On" /> : <Minus className="mt-px h-3.5 w-3.5 shrink-0 text-subtle" aria-label="Off" />}
              <span className="text-muted"><b className="font-medium capitalize text-fg">{s.key}.</b> {s.note}</span>
            </li>
          ))}
        </ul>
      )}
      {i.credits.length > 0 && (
        <div className="space-y-2 border-t border-border bg-warn/5 px-4 py-3">
          <div className="text-xs font-medium text-warn">Costs credits. Only you can approve it, and it is made by hand, not from here.</div>
          {i.credits.map((c) => (
            <div key={c.key} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="min-w-0 flex-1 basis-56">{c.text}</span>
              {c.answer ? (
                <span className="flex items-center gap-2"><Badge tone={c.answer === "approved" ? "ok" : "neutral"}>{c.answer === "approved" ? "Approved" : "Declined"}</Badge>
                  <button type="button" className="text-xs text-subtle underline hover:text-fg" disabled={busy} onClick={() => send({ action: "credit", key: c.key, answer: null }, "Cleared")}>Change</button></span>
              ) : (
                <span className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => send({ action: "credit", key: c.key, answer: "approved" }, "Approval noted. Nothing was generated.")}>Approve</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => send({ action: "credit", key: c.key, answer: "declined" }, "Declined")}>Decline</Button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {linkable && (
        <div className="border-t border-border">
          {i.video && i.kit ? (
            <>
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[13px] text-muted hover:text-fg">
                <span className="truncate">Set up the new version of {i.video.title}</span><ChevronDown className={cn("h-4 w-4 shrink-0 transition", open && "rotate-180")} />
              </button>
              {open && <KitForm key={JSON.stringify(i.kit)} videoId={i.video.id} kit={i.kit} library={library} clips={clips} />}
            </>
          ) : (
            <label className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px] text-muted">
              Clip in Content
              <Select className="h-9 min-w-0 flex-1 basis-52" value="" disabled={busy} onChange={(e) => send({ action: "link", videoId: e.target.value }, "Linked")}>
                <option value="">Choose...</option>
                {clips.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </Select>
            </label>
          )}
        </div>
      )}
    </Card>
  );
}

function KitForm({ videoId, kit, library, clips }: { videoId: string; kit: ClipKit; library: Library; clips: Clip[] }) {
  const { act, busy } = useAct();
  const initial = useMemo(() => ({
    text: kit.text, cleanVideoId: kit.cleanVideoId ?? "", noSubs: kit.subtitles?.length === 0, subs: kit.subtitles?.length ? toSrt(kit.subtitles) : "",
    info: kit.info.join("\n"), caption: kit.caption ?? "", soundAssetId: kit.soundAssetId ?? "", voiceAssetId: kit.voiceAssetId ?? "",
  }), [kit]);
  const [d, setD] = useState(initial);
  const save = () => act(() => api(`/api/ai-influencer/clips/${videoId}`, {
    method: "PATCH",
    json: {
      text: d.text, cleanVideoId: d.text === "burned" ? d.cleanVideoId || null : null,
      ...(d.text === "burned" ? { subtitles: d.noSubs ? "" : d.subs.trim() ? d.subs : null } : {}),
      info: d.info.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 4), caption: d.caption.trim() || null, soundAssetId: d.soundAssetId || null, voiceAssetId: d.voiceAssetId || null,
    },
  }), "Saved");
  return (
    <div className="space-y-4 border-t border-border bg-bg-soft/50 p-4">
      <div>
        <div className="mb-1.5 text-[13px] font-medium">Text burned into the picture?</div>
        <Segmented value={d.text} onChange={(text) => setD({ ...d, text })} options={[{ value: "unknown", label: "Not sure" }, { value: "clean", label: "No text" }, { value: "burned", label: "Has text" }]} />
      </div>
      {d.text === "burned" && (
        <>
          <Field label="Same clip without the text">
            <Select value={d.cleanVideoId} onChange={(e) => setD({ ...d, cleanVideoId: e.target.value })}>
              <option value="">None, so it is not mirrored</option>
              {clips.filter((c) => c.id !== videoId).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </Select>
          </Field>
          {d.cleanVideoId && (
            <div className="space-y-2">
              {!d.noSubs && (
                <Field label="Subtitles to put back" hint="SRT">
                  <Textarea rows={5} className="font-mono text-xs" value={d.subs} onChange={(e) => setD({ ...d, subs: e.target.value })} placeholder={"1\n00:00:00,500 --> 00:00:02,000\nMy friend, never boil the lentils."} />
                </Field>
              )}
              <Switch checked={d.noSubs} onChange={(noSubs) => setD({ ...d, noSubs })} label="It needs no subtitles" />
            </div>
          )}
        </>
      )}
      <Field label="New info on screen" hint="one per line, up to 4">
        <Textarea rows={3} value={d.info} onChange={(e) => setD({ ...d, info: e.target.value })} placeholder={"Serves 4, ready in 25 minutes\nRed lentils need no soaking"} />
      </Field>
      <p className="-mt-2 text-xs text-subtle">Write facts of your own. Do not copy hooks from other accounts.</p>
      <Field label="Description of the repost" hint="empty = the original one">
        <Textarea rows={3} value={d.caption} onChange={(e) => setD({ ...d, caption: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Background sound">
          <Select value={d.soundAssetId} onChange={(e) => setD({ ...d, soundAssetId: e.target.value })}>
            <option value="">Pick one for me</option>
            {library.sounds.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label="Voice track">
          <Select value={d.voiceAssetId} onChange={(e) => setD({ ...d, voiceAssetId: e.target.value })}>
            <option value="">None, keep the clip&apos;s sound</option>
            {library.voices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
      </div>
      <Button size="sm" variant="primary" disabled={busy || JSON.stringify(d) === JSON.stringify(initial)} onClick={save}>Save</Button>
    </div>
  );
}
