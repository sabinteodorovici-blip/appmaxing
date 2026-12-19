import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { DeleteProduct, ProductForm } from "@/components/library/product-form";
import { Uploader } from "@/components/library/uploader";
import { getProduct, listProducts } from "@/server/services/products";
import { listVideos } from "@/server/services/videos";
import { fileUrl } from "@/server/config";
import { formatDuration } from "@/lib/utils";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  const [videos, products] = await Promise.all([listVideos({ productId: id }), listProducts()]);
  return (
    <>
      <Link href="/products" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> Produse</Link>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">{product.name}</h1>
        <DeleteProduct id={id} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card><CardHeader title="Detalii produs" /><div className="p-5"><ProductForm product={product} /></div></Card>
        <Card>
          <CardHeader title={`Videouri (${videos.length})`} />
          <div className="p-5">
            <Uploader products={products} defaultProductId={id} />
            <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
              {videos.map((v) => (
                <Link key={v.id} href={`/library/${v.id}`} className="group">
                  <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-bg-soft">
                    {v.thumbPath && <img src={fileUrl(v.thumbPath)!} alt="" className="h-full w-full object-cover" />}
                    <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px]">{formatDuration(v.durationMs)}</span>
                  </div>
                  <div className="mt-1 truncate text-xs text-muted group-hover:text-fg">{v.title}</div>
                </Link>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
