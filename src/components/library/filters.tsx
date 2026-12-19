"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui/form";

export function LibraryFilters({ products, tags }: { products: Array<{ id: string; name: string }>; tags: string[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    router.replace(`/library?${p}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
        <Input defaultValue={sp.get("q") ?? ""} placeholder="Search title or tag" className="h-9 w-60 pl-9"
          onKeyDown={(e) => e.key === "Enter" && set("q", (e.target as HTMLInputElement).value)} onBlur={(e) => set("q", e.target.value)} />
      </div>
      <Select value={sp.get("productId") ?? ""} onChange={(e) => set("productId", e.target.value)} className="h-9 w-48">
        <option value="">All products</option>
        <option value="none">No product</option>
        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      <Select value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} className="h-9 w-44">
        <option value="">Any status</option>
        <option value="untranscribed">Not transcribed</option>
        <option value="transcribed">Transcribed</option>
        <option value="edited">Edited</option>
        <option value="rendered">Rendered</option>
      </Select>
      <Select value={sp.get("source") ?? ""} onChange={(e) => set("source", e.target.value)} className="h-9 w-36">
        <option value="">Any source</option>
        <option value="upload">Upload</option>
        <option value="higgsfield">Higgsfield</option>
        <option value="ugc">UGC</option>
        <option value="other">Other</option>
      </Select>
      {tags.length > 0 && (
        <Select value={sp.get("tag") ?? ""} onChange={(e) => set("tag", e.target.value)} className="h-9 w-36">
          <option value="">Any tag</option>
          {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
        </Select>
      )}
    </div>
  );
}
