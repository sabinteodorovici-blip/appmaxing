import Link from "next/link";
import { Suspense } from "react";
import { Film, Package, Rocket, Scissors } from "lucide-react";
import { PageHeader, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProductForm } from "@/components/library/product-form";
import { ProductFilters } from "@/components/products/product-filters";
import { listProducts, productCategories, productStatusCounts, productTags, type ProductFilter, type ProductListItem } from "@/server/services/products";
import { fileUrl } from "@/server/config";
import { PRODUCT_STATUS_LABEL, PRODUCT_STATUS_TONE, formatPrice } from "@/lib/products";

export const metadata = { title: "Produse" };

function ProductCard({ p }: { p: ProductListItem }) {
  const cover = p.image || fileUrl(p.coverThumb);
  const price = formatPrice(p.price, p.currency);
  return (
    <Link href={`/products/${p.id}`} className="flex gap-4 rounded-xl border border-border bg-card/70 p-4 transition hover:border-border-strong hover:bg-card-hover">
      <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-bg-soft">
        {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-subtle"><Package className="h-6 w-6" /></div>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="truncate font-medium">{p.name}</div>
          <Badge tone={PRODUCT_STATUS_TONE[p.status]}>{PRODUCT_STATUS_LABEL[p.status] ?? p.status}</Badge>
        </div>
        <div className="mt-0.5 truncate text-xs text-subtle">{[p.category, p.sku, price].filter(Boolean).join(" · ") || "fara detalii"}</div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge><Film className="h-3 w-3" />{p.videoCount}</Badge>
          {p.editCount > 0 && <Badge tone="violet"><Scissors className="h-3 w-3" />{p.editCount}</Badge>}
          {p.renderCount > 0 && <Badge tone="ok"><Rocket className="h-3 w-3" />{p.renderCount}</Badge>}
          {p.angles.length > 0 && <Badge tone="volt">{p.angles.length} hook-uri</Badge>}
        </div>
      </div>
    </Link>
  );
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filter: ProductFilter = { q: sp.q, category: sp.category, status: sp.status, tag: sp.tag, sort: sp.sort as ProductFilter["sort"] };
  const [products, categories, counts, tags] = await Promise.all([listProducts(filter), productCategories(), productStatusCounts(), productTags()]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  // Grupare pe categorii (doar cand nu filtrezi deja pe o categorie).
  const groups = new Map<string, ProductListItem[]>();
  for (const p of products) {
    const k = filter.category ? filter.category : p.category || "Fara categorie";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === "Fara categorie" ? 1 : b === "Fara categorie" ? -1 : a.localeCompare(b)));

  return (
    <>
      <PageHeader
        title="Produse"
        subtitle={`${total} produse · ${counts.winner ?? 0} castigatoare · ${counts.testing ?? 0} in test. Fiecare video se leaga de un produs.`}
      />
      <Card className="mb-8">
        <CardHeader title="Produs nou" subtitle="Unghiurile de vanzare devin hook-urile implicite cand editezi un video al produsului." />
        <div className="p-5"><ProductForm categories={categories.map((c) => c.name)} /></div>
      </Card>
      <div className="mb-5">
        <Suspense><ProductFilters categories={categories} tags={tags} /></Suspense>
      </div>
      {products.length === 0 ? (
        <EmptyState icon={<Package className="h-5 w-5" />} title="Niciun produs" text={total ? "Schimba filtrele." : "Adauga primul produs ca sa grupezi videourile pe el."} />
      ) : (
        <div className="space-y-8">
          {ordered.map(([cat, items]) => (
            <section key={cat}>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="font-display text-[15px] font-semibold">{cat}</h2>
                <Badge>{items.length}</Badge>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((p) => <ProductCard key={p.id} p={p} />)}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
