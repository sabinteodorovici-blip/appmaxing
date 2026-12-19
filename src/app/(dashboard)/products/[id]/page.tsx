import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DeleteProduct, ProductForm } from "@/components/library/product-form";
import { Uploader } from "@/components/library/uploader";
import { AutoRefresh } from "@/components/library/auto-refresh";
import { VideoGrid, type GridVideo } from "@/components/library/video-grid";
import { productCategories, productOptions, productSummary } from "@/server/services/products";
import { listVideos } from "@/server/services/videos";
import { fileUrl } from "@/server/config";
import { PRODUCT_STATUS_LABEL, PRODUCT_STATUS_TONE, formatPrice } from "@/lib/products";

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-border bg-card/70 px-4 py-3">
      <div className="text-xs text-subtle">{label}</div>
      <div className="mt-1 font-display text-xl font-bold tabular-nums">{value}</div>
    </div>
  );
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await productSummary(id);
  if (!product) notFound();
  const videos = await listVideos({ productId: id });
  const [products, categories] = await Promise.all([productOptions(), productCategories()]);
  const grid: GridVideo[] = videos.map((v) => ({
    id: v.id, title: v.title, status: v.status, thumbUrl: fileUrl(v.thumbPath), durationMs: v.durationMs, productId: v.productId,
    hasTranscript: v.hasTranscript, editCount: v.editCount, renderCount: v.renderCount, tags: v.tags,
  }));
  const price = formatPrice(product.price, product.currency);
  return (
    <>
      <AutoRefresh active={videos.some((v) => v.status === "importing")} />
      <Link href="/products" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> Produse</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold">{product.name}</h1>
            <Badge tone={PRODUCT_STATUS_TONE[product.status]}>{PRODUCT_STATUS_LABEL[product.status] ?? product.status}</Badge>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            {[product.category, product.sku, price].filter(Boolean).join(" · ")}
            {product.url && <a href={product.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-volt hover:underline">magazin <ExternalLink className="h-3 w-3" /></a>}
            {product.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
          </div>
        </div>
        <DeleteProduct id={id} />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Videouri" value={product.videoCount} />
        <Stat label="Pregatite" value={product.readyCount} />
        <Stat label="Edituri" value={product.editCount} />
        <Stat label="Randari gata" value={product.renderCount} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Detalii produs" />
          <div className="p-5"><ProductForm product={product} categories={categories.map((c) => c.name)} /></div>
        </Card>
        <Card>
          <CardHeader title={`Videouri (${videos.length})`} subtitle="Selecteaza mai multe ca sa le muti la alt produs sau sa le pui taguri." />
          <div className="p-5">
            <Uploader products={products} defaultProductId={id} />
            <div className="mt-5"><VideoGrid videos={grid} products={products} compact /></div>
          </div>
        </Card>
      </div>
    </>
  );
}
