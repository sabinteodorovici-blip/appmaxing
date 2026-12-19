"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui/form";
import { PRODUCT_STATUS_LABEL } from "@/lib/products";

export function ProductFilters({ categories, tags }: { categories: Array<{ name: string; count: number }>; tags: string[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    router.replace(`/products${p.size ? `?${p}` : ""}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
        <Input defaultValue={sp.get("q") ?? ""} placeholder="Cauta nume, SKU, tag" className="h-9 w-60 pl-9"
          onKeyDown={(e) => e.key === "Enter" && set("q", (e.target as HTMLInputElement).value)} onBlur={(e) => set("q", e.target.value)} />
      </div>
      <Select value={sp.get("category") ?? ""} onChange={(e) => set("category", e.target.value)} className="h-9 w-44">
        <option value="">Toate categoriile</option>
        {categories.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}
      </Select>
      <Select value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} className="h-9 w-44">
        <option value="">Fara arhivate</option>
        <option value="all">Toate statusurile</option>
        {Object.entries(PRODUCT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>
      {tags.length > 0 && (
        <Select value={sp.get("tag") ?? ""} onChange={(e) => set("tag", e.target.value)} className="h-9 w-36">
          <option value="">Orice tag</option>
          {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
        </Select>
      )}
      <Select value={sp.get("sort") ?? ""} onChange={(e) => set("sort", e.target.value)} className="h-9 w-40">
        <option value="">Cele mai noi</option>
        <option value="videos">Cele mai multe videouri</option>
        <option value="name">Alfabetic</option>
      </Select>
    </div>
  );
}
