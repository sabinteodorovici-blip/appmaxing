import Link from "next/link";
import { Package } from "lucide-react";
import { PageHeader, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { ProductForm } from "@/components/library/product-form";
import { listProducts } from "@/server/services/products";

export const metadata = { title: "Produse" };

export default async function ProductsPage() {
  const products = await listProducts();
  return (
    <>
      <PageHeader title="Produse" subtitle="Produsele din magazin. Fiecare video poate fi legat de un produs." />
      <Card className="mb-8">
        <CardHeader title="Produs nou" />
        <div className="p-5"><ProductForm /></div>
      </Card>
      {products.length === 0 ? (
        <EmptyState icon={<Package className="h-5 w-5" />} title="Niciun produs" text="Adauga primul produs ca sa grupezi videourile pe el." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <Link key={p.id} href={`/products/${p.id}`} className="flex gap-4 rounded-xl border border-border bg-card/70 p-4 transition hover:border-border-strong hover:bg-card-hover">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-bg-soft">
                {p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-subtle"><Package className="h-6 w-6" /></div>}
              </div>
              <div className="min-w-0">
                <div className="truncate font-medium">{p.name}</div>
                <div className="text-xs text-subtle">{p.sku || "fara SKU"}</div>
                <div className="mt-2 text-sm"><span className="font-semibold text-volt">{p.videoCount}</span> <span className="text-muted">videouri</span></div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
