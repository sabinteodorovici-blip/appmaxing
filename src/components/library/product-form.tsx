"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { PRODUCT_STATUS_LABEL, splitList } from "@/lib/products";

type P = {
  id?: string;
  name: string;
  sku: string | null;
  url: string | null;
  image: string | null;
  notes: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | null;
  currency?: string;
  status?: string;
  tags?: string[];
  angles?: string[];
};

type FormState = Omit<P, "tags" | "angles" | "price"> & { tags: string; angles: string; price: string };

const empty: FormState = { name: "", sku: "", url: "", image: "", notes: "", description: "", category: "", price: "", currency: "EUR", status: "active", tags: "", angles: "" };

function toForm(p?: P): FormState {
  if (!p) return empty;
  return { ...empty, ...p, price: p.price == null ? "" : String(p.price), tags: (p.tags ?? []).join(", "), angles: (p.angles ?? []).join("\n"), currency: p.currency ?? "EUR", status: p.status ?? "active" };
}

export function ProductForm({ product, categories = [], onDone }: { product?: P; categories?: string[]; onDone?: () => void }) {
  const [p, setP] = useState<FormState>(toForm(product));
  const [advanced, setAdvanced] = useState(!!product);
  const router = useRouter();
  const toast = useToast();
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setP({ ...p, [k]: e.target.value });
  const save = async () => {
    const json = {
      name: p.name,
      sku: p.sku || null,
      url: p.url || null,
      image: p.image || null,
      notes: p.notes || null,
      description: p.description || null,
      category: p.category?.trim() || null,
      price: p.price.trim() ? Number(p.price.replace(",", ".")) : null,
      currency: p.currency || "EUR",
      status: p.status,
      tags: splitList(p.tags),
      angles: splitList(p.angles, /\n/),
    };
    try {
      if (product?.id) await api(`/api/products/${product.id}`, { method: "PATCH", json });
      else await api("/api/products", { method: "POST", json });
      toast(product?.id ? "Produs salvat" : "Produs adaugat");
      if (!product?.id) setP(empty);
      router.refresh();
      onDone?.();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nume produs"><Input value={p.name} onChange={set("name")} placeholder="ex. Lampa LED pentru masina" /></Field>
      <Field label="Categorie">
        <Input value={p.category ?? ""} onChange={set("category")} list="product-categories" placeholder="ex. Auto, Casa, Beauty" />
        <datalist id="product-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label="Status">
        <Select value={p.status} onChange={set("status")}>
          {Object.entries(PRODUCT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-[1fr_90px] gap-2">
        <Field label="Pret"><Input inputMode="decimal" value={p.price} onChange={set("price")} placeholder="29.99" /></Field>
        <Field label="Moneda"><Input value={p.currency} maxLength={3} onChange={set("currency")} /></Field>
      </div>
      <Field label="Unghiuri de vanzare / hook-uri" hint="unul pe linie" className="sm:col-span-2">
        <Textarea rows={3} value={p.angles} onChange={set("angles")} placeholder={"This changed my morning routine\nStop wasting money on ..."} />
      </Field>
      {advanced ? (
        <>
          <Field label="SKU"><Input value={p.sku ?? ""} onChange={set("sku")} /></Field>
          <Field label="Taguri" hint="separate prin virgula"><Input value={p.tags} onChange={set("tags")} placeholder="gadget, cadou, viral" /></Field>
          <Field label="Link magazin"><Input value={p.url ?? ""} onChange={set("url")} placeholder="https://" /></Field>
          <Field label="Link imagine"><Input value={p.image ?? ""} onChange={set("image")} placeholder="https://" /></Field>
          <Field label="Descriere" className="sm:col-span-2"><Textarea rows={2} value={p.description ?? ""} onChange={set("description")} placeholder="Ce face produsul, pentru cine e" /></Field>
          <Field label="Note" className="sm:col-span-2"><Textarea rows={2} value={p.notes ?? ""} onChange={set("notes")} placeholder="Ce a mers, ce nu, idei de continut" /></Field>
        </>
      ) : (
        <button type="button" onClick={() => setAdvanced(true)} className="text-left text-[13px] text-volt hover:underline sm:col-span-2">+ SKU, taguri, linkuri, descriere</button>
      )}
      <div className="flex justify-end sm:col-span-2">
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
