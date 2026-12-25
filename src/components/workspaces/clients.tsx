"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { WORKSPACE_COLORS } from "@/lib/workspace-colors";
import { Dialog } from "./workspace-dialogs";

export type ClientOption = { id: string; name: string; color: string };

export function ClientDot({ color, className }: { color?: string | null; className?: string }) {
  return <span className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", !color && "border border-border-strong", className)} style={color ? { background: color } : undefined} />;
}

/** Alege clientul unui workspace direct din lista; se salveaza imediat. */
export function ClientSelect({ workspaceId, clientId, clients, className }: { workspaceId: string; clientId: string | null; clients: ClientOption[]; className?: string }) {
  const [value, setValue] = useState(clientId ?? "");
  const [saved, setSaved] = useState(clientId);
  const router = useRouter();
  const toast = useToast();
  if (saved !== clientId) {
    setSaved(clientId);
    setValue(clientId ?? "");
  }
  return (
    <span className={cn("relative inline-block", className)}>
      <ClientDot color={clients.find((c) => c.id === value)?.color} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
      <Select aria-label="Client" value={value} className="h-8 pl-7 text-[13px]" onChange={async (e) => {
        const next = e.target.value;
        const before = value;
        setValue(next);
        try {
          await api(`/api/workspaces/${workspaceId}`, { method: "PATCH", json: { clientId: next || null } });
          router.refresh();
        } catch (err) {
          setValue(before);
          toast((err as Error).message, "error");
        }
      }}>
        <option value="">No client</option>
        {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
    </span>
  );
}

/** Butonul "Clients": adauga, redenumeste, schimba culoarea sau sterge clienti. */
export function ClientsButton({ clients }: { clients: ClientOption[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><UserRound className="h-4 w-4" /> Clients</Button>
      {open && (
        <Dialog title="Clients" onClose={() => setOpen(false)}>
          <p className="mb-4 text-sm text-muted">Who each workspace belongs to. This is only a label in your account, clients don&apos;t get a login.</p>
          <div className="space-y-2">
            {clients.map((c) => <ClientRow key={c.id} client={c} busy={busy} run={run} />)}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => api("/api/clients", { method: "POST", json: { name } }))) setName("");
          }}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="New client name" aria-label="New client name" />
            <Button type="submit" variant="primary" disabled={busy || !name.trim()}><Plus className="h-4 w-4" /> Add</Button>
          </form>
        </Dialog>
      )}
    </>
  );
}

function ClientRow({ client, busy, run }: { client: ClientOption; busy: boolean; run: (fn: () => Promise<unknown>) => Promise<boolean> }) {
  const [name, setName] = useState(client.name);
  const url = `/api/clients/${client.id}`;
  const save = async () => {
    const next = name.trim();
    if (!next || next === client.name) return setName(client.name);
    if (!(await run(() => api(url, { method: "PATCH", json: { name: next } })))) setName(client.name);
  };
  return (
    <div className="flex items-center gap-2">
      <button type="button" disabled={busy} title="Change color" aria-label={`Change color of ${client.name}`} className="shrink-0 rounded-lg p-2.5 hover:bg-card-hover"
        onClick={() => run(() => api(url, { method: "PATCH", json: { color: WORKSPACE_COLORS[(WORKSPACE_COLORS.indexOf(client.color) + 1) % WORKSPACE_COLORS.length] } }))}>
        <ClientDot color={client.color} className="block h-4 w-4" />
      </button>
      <Input value={name} maxLength={60} aria-label={`Name of ${client.name}`} onChange={(e) => setName(e.target.value)} onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      <Button type="button" variant="ghost" disabled={busy} aria-label={`Delete ${client.name}`} onClick={() => {
        if (confirm(`Delete the client ${client.name}? Its workspaces stay, without a client.`)) void run(() => api(url, { method: "DELETE" }));
      }}><Trash2 className="h-4 w-4" /></Button>
    </div>
  );
}
