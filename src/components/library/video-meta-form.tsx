"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Field, Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type V = { id: string; title: string; productId: string | null; source: string; tags: string[] };

export function VideoMetaForm({ video, products }: { video: V; products: Array<{ id: string; name: string }> }) {
  const [v, setV] = useState({ ...video, tagsText: video.tags.join(", ") });
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const toast = useToast();

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/videos/${video.id}`, {
        method: "PATCH",
        json: {
          title: v.title,
          productId: v.productId || null,
          source: v.source,
          tags: v.tagsText.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean),
        },
      });
      toast("Salvat");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm("Stergi videoul, editurile si randarile lui? Fisierele se sterg de pe disc.")) return;
    await api(`/api/videos/${video.id}`, { method: "DELETE" });
    router.push("/library");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Field label="Titlu"><Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Produs">
        <Select value={v.productId ?? ""} onChange={(e) => setV({ ...v, productId: e.target.value || null })}>
          <option value="">Fara produs</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
      <Field label="Sursa">
        <Select value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })}>
          <option value="upload">Upload</option>
          <option value="higgsfield">Higgsfield</option>
          <option value="ugc">UGC</option>
          <option value="other">Altul</option>
        </Select>
      </Field>
      <Field label="Tag-uri" hint="separate prin virgula">
        <Input value={v.tagsText} onChange={(e) => setV({ ...v, tagsText: e.target.value })} placeholder="hook-test, unboxing" />
      </Field>
      <div className="flex items-center justify-between pt-1">
        <Button variant="danger" size="sm" onClick={remove}><Trash2 className="h-3.5 w-3.5" /> Sterge</Button>
        <Button variant="primary" size="sm" onClick={save} disabled={saving}>{saving ? "Salvez..." : "Salveaza"}</Button>
      </div>
    </div>
  );
}
