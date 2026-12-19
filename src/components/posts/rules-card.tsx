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
  ["staggerMinMinutes", "Esalonare min"],
  ["staggerMaxMinutes", "Esalonare max"],
  ["globalGapMinutes", "Pauza globala"],
  ["gapJitterMinutes", "Jitter"],
];

export function RulesCard({ initial, mode: initialMode, connected, total }: { initial: Rules; mode: "mock" | "live"; connected: number; total: number }) {
  const [mode, setMode] = useState(initialMode);
  const changeMode = async (m: "mock" | "live") => {
    if (m === "live" && !confirm(`Treci pe publicare LIVE? Postarile programate vor pleca pe Facebook / Instagram (${connected} din ${total} Pagini conectate).`)) return;
    try {
      const r = await api<{ mode: "mock" | "live" }>("/api/settings/publisher", { method: "PATCH", json: { mode: m } });
      setMode(r.mode);
      toast(r.mode === "live" ? "Publicare LIVE activata" : "Mod test: nimic nu mai iese din aplicatie");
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
      <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-volt" /> Reguli anti-spam</span>}
        subtitle={mode === "live" ? "Publicare LIVE: postarile pleaca pe Paginile conectate. Paginile neconectate primesc eroare." : "Mod test (mock): nimic nu iese din aplicatie; publicarile se scriu in storage/mock-published.jsonl."} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <Segmented value={mode} onChange={changeMode} options={[{ value: "mock", label: "Test (mock)" }, { value: "live", label: "Live" }]} />
        <span className={mode === "live" ? "text-xs font-medium text-volt" : "text-xs text-subtle"}>{connected}/{total} Pagini conectate</span>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2">
        {FIELDS.map(([k, label]) => (
          <Field key={k} label={label} hint="min">
            <Input type="number" min={0} value={r[k]} onChange={(e) => setR({ ...r, [k]: Number(e.target.value) })} />
          </Field>
        ))}
        <p className="text-xs leading-relaxed text-subtle sm:col-span-2">
          Aceeasi postare pleaca pe Pagini la intervale aleatoare intre esalonarea min si max. Intre oricare doua publicari
          (orice Pagina) trec minim pauza globala. Jitter-ul se adauga aleator peste pauza minima a fiecarei Pagini.
        </p>
        <p className="text-xs text-subtle sm:col-span-2">Limita pe zi, pauza minima, orele active si fusul orar se seteaza separat pe fiecare Pagina.</p>
        <div className="flex justify-end sm:col-span-2">
          <Button variant="primary" size="sm" disabled={!dirty || busy} onClick={async () => {
            setBusy(true);
            try {
              const next = await api<Rules>("/api/settings/scheduler", { method: "PATCH", json: r });
              setR(next);
              setSaved(next);
              toast("Reguli salvate. Se aplica la urmatoarele programari.");
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}>Salveaza</Button>
        </div>
      </div>
    </Card>
  );
}
