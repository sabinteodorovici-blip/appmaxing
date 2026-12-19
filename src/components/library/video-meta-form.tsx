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
      toast("Saved");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm("Delete this video with its edits and renders? The files are deleted too.")) return;
    await api(`/api/videos/${video.id}`, { method: "DELETE" });
    router.push("/library");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Field label="Title"><Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Product">
        <Select value={v.productId ?? ""} onChange={(e) => setV({ ...v, productId: e.target.value || null })}>
          <option value="">No product</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
      <Field label="Source">
        <Select value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })}>
          <option value="upload">Upload</option>
          <option value="higgsfield">Higgsfield</option>
          <option value="ugc">UGC</option>
          <option value="other">Other</option>
        </Select>
      </Field>
      <Field label="Tags" hint="comma separated">
        <Input value={v.tagsText} onChange={(e) => setV({ ...v, tagsText: e.target.value })} placeholder="hook-test, unboxing" />
      </Field>
      <div className="flex items-center justify-between pt-1">
        <Button variant="danger" size="sm" onClick={remove}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
        <Button variant="primary" size="sm" onClick={save} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
      </div>
    </div>
  );
}
