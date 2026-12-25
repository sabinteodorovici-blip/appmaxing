"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { WORKSPACE_COLORS as COLORS } from "@/lib/workspace-colors";
import type { ClientOption } from "./clients";

type W = { id?: string; name: string; color: string; notes: string | null; productLink?: string | null; ctaKeyword?: string | null; clientId?: string | null };

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-card-hover hover:text-fg" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function WorkspaceForm({ initial, clients, onSave, onCancel }: { initial: W; clients: ClientOption[]; onSave: (w: W) => Promise<void>; onCancel: () => void }) {
  const [w, setW] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSave(w); } finally { setBusy(false); } }}>
      <Field label="Name"><Input autoFocus value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} placeholder="Niche or brand name" /></Field>
      {clients.length > 0 && (
        <Field label="Client" hint="who it belongs to">
          <Select value={w.clientId ?? ""} onChange={(e) => setW({ ...w, clientId: e.target.value || null })}>
            <option value="">No client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      )}
      <div>
        <div className="mb-1.5 text-[13px] font-medium text-fg/90">Color</div>
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button type="button" key={c} onClick={() => setW({ ...w, color: c })} aria-label={c}
              className={cn("h-7 w-7 rounded-full ring-offset-2 ring-offset-card", w.color === c && "ring-2 ring-fg")} style={{ background: c }} />
          ))}
        </div>
      </div>
      <Field label="CTA keyword" hint="replaces {{keyword}}, e.g. PUP"><Input value={w.ctaKeyword ?? ""} onChange={(e) => setW({ ...w, ctaKeyword: e.target.value })} placeholder="PUP" /></Field>
      <Field label="Product link" hint="replaces {{link}} in Post descriptions; empty = those lines are hidden"><Input value={w.productLink ?? ""} onChange={(e) => setW({ ...w, productLink: e.target.value })} placeholder="https://yourstore.com/products/..." /></Field>
      <Field label="Notes" hint="optional"><Textarea rows={3} value={w.notes ?? ""} onChange={(e) => setW({ ...w, notes: e.target.value })} placeholder="Goals, contacts, store link..." /></Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy || !w.name.trim()}>Save</Button>
      </div>
    </form>
  );
}

export function NewWorkspaceButton({ clients }: { clients: ClientOption[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Button size="sm" variant="primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New workspace</Button>
      {open && (
        <Dialog title="New workspace" onClose={() => setOpen(false)}>
          <WorkspaceForm clients={clients} initial={{ name: "", color: COLORS[0], notes: "", clientId: null }} onCancel={() => setOpen(false)} onSave={async (w) => {
            try {
              const created = await api<{ id: string }>("/api/workspaces", { method: "POST", json: w });
              setOpen(false);
              router.push(`/workspaces/${created.id}`);
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }} />
        </Dialog>
      )}
    </>
  );
}

export function EditWorkspaceButtons({ workspace, clients }: { workspace: W & { id: string }; clients: ClientOption[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
      <Button size="sm" variant="ghost" onClick={async () => {
        if (!confirm(`Delete the workspace ${workspace.name}? Its Pages stay, without a workspace.`)) return;
        await api(`/api/workspaces/${workspace.id}`, { method: "DELETE" });
        router.push("/workspaces");
        router.refresh();
      }}><Trash2 className="h-3.5 w-3.5" /></Button>
      {open && (
        <Dialog title="Edit workspace" onClose={() => setOpen(false)}>
          <WorkspaceForm clients={clients} initial={workspace} onCancel={() => setOpen(false)} onSave={async (w) => {
            try {
              await api(`/api/workspaces/${workspace.id}`, { method: "PATCH", json: { name: w.name, color: w.color, notes: w.notes, productLink: w.productLink ?? null, ctaKeyword: w.ctaKeyword ?? null, clientId: w.clientId ?? null } });
              setOpen(false);
              router.refresh();
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }} />
        </Dialog>
      )}
    </>
  );
}

/** Adauga in workspace Pagini existente (care nu sunt in alt workspace sau sunt). */
export function AddPagesToWorkspace({ workspaceId, pages }: { workspaceId: string; pages: Array<{ id: string; name: string; platform: string; workspaceName: string | null }> }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const router = useRouter();
  const toast = useToast();
  if (!pages.length) return null;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add existing Pages</Button>
      {open && (
        <Dialog title="Add Pages to this workspace" onClose={() => setOpen(false)}>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {pages.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-card-hover">
                <input type="checkbox" checked={sel.has(p.id)} className="accent-[var(--color-volt)]"
                  onChange={() => setSel((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
                <span className="flex-1 truncate">{p.name}</span>
                <span className="text-xs text-subtle">{p.workspaceName ?? "No workspace"}</span>
              </label>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={!sel.size} onClick={async () => {
              const r = await api<{ moved: number }>("/api/pages/assign", { method: "POST", json: { pageIds: [...sel], workspaceId } });
              toast(`${r.moved} Pages added`);
              setOpen(false);
              setSel(new Set());
              router.refresh();
            }}>Add {sel.size || ""}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
