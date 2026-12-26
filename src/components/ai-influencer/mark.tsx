"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AiTag } from "@/components/ui/ai-tag";
import { Switch } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { Avatar } from "@/components/analytics/bits";

/** Comutatorul "AI Influencer" al unui cont. Serverul il accepta doar de la admin. */
export function MarkSwitch({ pageId, name, marked, detailed = false }: { pageId: string; name: string; marked: boolean; detailed?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const set = async (v: boolean) => {
    if (busy) return;
    if (!v && !confirm(`Remove the AI Influencer mark from ${name}? Reposts waiting in the queue are canceled.`)) return;
    setBusy(true);
    try {
      await api(`/api/ai-influencer/pages/${pageId}`, { method: "PATCH", json: { aiInfluencer: v } });
      toast(v ? `${name} is marked. Its autopilot is still off.` : "Mark removed");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const sw = <Switch checked={marked} onChange={set} label={<span className="text-[13px] font-medium">AI Influencer</span>} />;
  if (!detailed) return sw;
  return (
    <div className="space-y-3">
      {sw}
      <p className="max-w-2xl text-[13px] text-muted">
        For accounts run by an AI character. The account gets the tag everywhere and its own rules: a reel that catches on is posted again once, 7 days later, as a new version.
        The product autopilot and the split tests leave it alone. Marking starts nothing.
      </p>
      {marked && <Link href={`/pages/${pageId}?tab=ai`} className="inline-block text-[13px] text-volt hover:underline">Open rules and plan</Link>}
    </div>
  );
}

/** Dupa conectare: conturile noi, fiecare cu comutatorul lui. */
export function FreshAccounts({ accounts }: { accounts: Array<{ id: string; name: string; platform: string; avatarUrl: string | null; aiInfluencer: boolean }> }) {
  if (!accounts.length) return null;
  return (
    <div className="mb-5 rounded-xl border border-violet/40 bg-violet/5 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">Is any of these an <AiTag /> account?</div>
      <p className="mt-1 text-[13px] text-muted">Turn it on for accounts run by an AI character. You can change it later in the account settings. Nothing is posted.</p>
      <ul className="mt-3 divide-y divide-border">
        {accounts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <Avatar src={a.avatarUrl} name={a.name} className="h-8 w-8" />
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm"><PlatformIcon platform={a.platform} className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.name}</span></span>
            <MarkSwitch pageId={a.id} name={a.name} marked={a.aiInfluencer} />
          </li>
        ))}
      </ul>
    </div>
  );
}
