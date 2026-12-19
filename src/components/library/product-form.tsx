"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type P = { id?: string; name: string; sku: string | null; url: string | null; image: string | null; notes: string | null };

export function ProductForm({ product, onDone }: { product?: P; onDone?: () => void }) {
  const [p, setP] = useState<P>(product ?? { name: "", sku: "", url: "", image: "", notes: "" });
  const router = useRouter();
  const toast = useToast();
  const save = async () => {
    try {
      if (product?.id) await api(`/api/products/${product.id}`, { method: "PATCH", json: p });
      else await api("/api/products", { method: "POST", json: p });
      toast(product?.id ? "Produs salvat" : "Produs adaugat");
      if (!product?.id) setP({ name: "", sku: "", url: "", image: "", notes: "" });
      router.refresh();
      onDone?.();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nume produs"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="ex. Lampa LED pentru masina" /></Field>
      <Field label="SKU"><Input value={p.sku ?? ""} onChange={(e) => setP({ ...p, sku: e.target.value })} /></Field>
      <Field label="Link magazin"><Input value={p.url ?? ""} onChange={(e) => setP({ ...p, url: e.target.value })} placeholder="https://" /></Field>
      <Field label="Link imagine"><Input value={p.image ?? ""} onChange={(e) => setP({ ...p, image: e.target.value })} placeholder="https://" /></Field>
      <Field label="Note" className="sm:col-span-2"><Textarea rows={2} value={p.notes ?? ""} onChange={(e) => setP({ ...p, notes: e.target.value })} placeholder="Unghiuri de vanzare, beneficii, hook-uri care merg" /></Field>
      <div className="sm:col-span-2 flex justify-end">
        <Button variant="primary" onClick={save} disabled={!p.name.trim()}>{product?.id ? "Salveaza" : <><Plus className="h-4 w-4" /> Adauga produs</>}</Button>
      </div>
    </div>
  );
}

export function DeleteProduct({ id }: { id: string }) {
  const router = useRouter();
  return (
    <Button variant="danger" size="sm" onClick={async () => {
      if (!confirm("Stergi produsul? Videourile raman in biblioteca, fara produs.")) return;
      await api(`/api/products/${id}`, { method: "DELETE" });
      router.push("/products");
      router.refresh();
    }}>Sterge produsul</Button>
  );
}
