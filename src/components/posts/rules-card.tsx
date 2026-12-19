"use client";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Segmented } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type Rules = { globalGapMinutes: number; staggerMinMinutes: number; staggerMaxMinutes: number; gapJitterMinutes: number; horizonDays: number };

const FIELDS: Array<[keyof Rules, string]> = [
  ["staggerMinMinutes", "Stagger min"],
  ["staggerMaxMinutes", "Stagger max"],
  ["globalGapMinutes", "Global gap"],
  ["gapJitterMinutes", "Jitter"],
];

export function RulesCard({ initial, mode: initialMode, connected, total }: { initial: Rules; mode: "mock" | "live"; connected: number; total: number }) {
  const [mode, setMode] = useState(initialMode);
  const changeMode = async (m: "mock" | "live") => {
    if (m === "live" && !confirm(`Switch to LIVE publishing? Scheduled posts will go out to Facebook / Instagram (${connected} of ${total} Pages connected).`)) return;
    try {
      const r = await api<{ mode: "mock" | "live" }>("/api/settings/publisher", { method: "PATCH", json: { mode: m } });
      setMode(r.mode);
      toast(r.mode === "live" ? "LIVE publishing enabled" : "Test mode: nothing leaves the app");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const [r, setR] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const dirty = JSON.stringify(r) !== JSON.stringify(saved);
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-volt" /> Anti-spam rules</span>}
        subtitle={mode === "live" ? "LIVE publishing: posts go out to connected Pages. Unconnected Pages get an error." : "Test mode (mock): nothing leaves the app; publishes are written to storage/mock-published.jsonl."} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <Segmented value={mode} onChange={changeMode} options={[{ value: "mock", label: "Test (mock)" }, { value: "live", label: "Live" }]} />
        <span className={mode === "live" ? "text-xs font-medium text-volt" : "text-xs text-subtle"}>{connected}/{total} Pages connected</span>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2">
        {FIELDS.map(([k, label]) => (
          <Field key={k} label={label} hint="min">
            <Input type="number" min={0} value={r[k]} onChange={(e) => setR({ ...r, [k]: Number(e.target.value) })} />
          </Field>
        ))}
        <p className="text-xs leading-relaxed text-subtle sm:col-span-2">
          The same post goes out to your Pages at random intervals between stagger min and max. At least the global gap
          passes between any two publishes (any Page). Jitter is added randomly on top of each Page&apos;s minimum gap.
        </p>
        <p className="text-xs text-subtle sm:col-span-2">Daily limit, minimum gap, active hours and time zone are set separately on each Page.</p>
        <div className="flex justify-end sm:col-span-2">
          <Button variant="primary" size="sm" disabled={!dirty || busy} onClick={async () => {
            setBusy(true);
            try {
              const next = await api<Rules>("/api/settings/scheduler", { method: "PATCH", json: r });
              setR(next);
              setSaved(next);
              toast("Rules saved. They apply to the next schedules.");
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}>Save</Button>
        </div>
      </div>
    </Card>
  );
}
