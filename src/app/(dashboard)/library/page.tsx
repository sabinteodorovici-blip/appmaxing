import Link from "next/link";
import { Suspense } from "react";
import { Film, LayoutGrid, Package, Rows3 } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Uploader } from "@/components/library/uploader";
import { LibraryFilters } from "@/components/library/filters";
import { AutoRefresh } from "@/components/library/auto-refresh";
import { VideoGrid, type GridVideo } from "@/components/library/video-grid";
import { allTags, listVideos, type VideoFilter } from "@/server/services/videos";
import { productOptions } from "@/server/services/products";
import { fileUrl } from "@/server/config";
import { cn } from "@/lib/utils";

export const metadata = { title: "Biblioteca" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filter: VideoFilter = { q: sp.q, productId: sp.productId, source: sp.source, tag: sp.tag, status: sp.status as VideoFilter["status"] };
  const byProduct = sp.view === "products";
  const [videos, products, tags] = await Promise.all([listVideos(filter), productOptions(), allTags()]);
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const busy = videos.some((v) => v.status === "importing");
  const grid: GridVideo[] = videos.map((v) => ({
    id: v.id,
    title: v.title,
    status: v.status,
    thumbUrl: fileUrl(v.thumbPath),
    durationMs: v.durationMs,
    productId: v.productId,
    productName: v.productId ? productName.get(v.productId) : null,
    hasTranscript: v.hasTranscript,
    editCount: v.editCount,
    renderCount: v.renderCount,
    width: v.width,
    height: v.height,
    tags: v.tags,
  }));

  const groups = new Map<string, GridVideo[]>();
  if (byProduct) {
    for (const v of grid) {
      const k = v.productId ?? "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(v);
    }
  }
  const viewHref = (view?: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "view" && v) as [string, string][]);
    if (view) p.set("view", view);
    return `/library${p.size ? `?${p}` : ""}`;
  };

  return (
    <>
      <AutoRefresh active={busy} />
      <PageHeader
        title="Biblioteca video"
        subtitle={`${videos.length} videouri · import, proxy si transcriere automate`}
        action={
          <div className="flex rounded-lg border border-border bg-card p-0.5">
            <Link href={viewHref()} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", !byProduct ? "bg-card-hover text-fg" : "text-muted hover:text-fg")}><LayoutGrid className="h-3.5 w-3.5" /> Grila</Link>
            <Link href={viewHref("products")} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", byProduct ? "bg-card-hover text-fg" : "text-muted hover:text-fg")}><Rows3 className="h-3.5 w-3.5" /> Pe produse</Link>
          </div>
        }
      />
      <Uploader products={products} />
      <div className="mb-4 mt-8">
        <Suspense>
          <LibraryFilters products={products} tags={tags} />
        </Suspense>
      </div>
      {videos.length === 0 ? (
        <EmptyState icon={<Film className="h-5 w-5" />} title="Niciun video gasit" text="Importa clipuri sau schimba filtrele." />
      ) : byProduct ? (
        <div className="space-y-10">
          {[...groups.entries()]
            .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : (productName.get(a) ?? "").localeCompare(productName.get(b) ?? "")))
            .map(([pid, vids]) => (
              <section key={pid || "none"}>
                <div className="mb-3 flex items-center gap-2">
                  <Package className="h-4 w-4 text-subtle" />
                  {pid ? (
                    <Link href={`/products/${pid}`} className="font-display text-[15px] font-semibold hover:text-volt">{productName.get(pid)}</Link>
                  ) : (
                    <span className="font-display text-[15px] font-semibold text-muted">Fara produs</span>
                  )}
                  <Badge>{vids.length}</Badge>
                </div>
                <VideoGrid videos={vids} products={products} />
              </section>
            ))}
        </div>
      ) : (
        <VideoGrid videos={grid} products={products} />
      )}
    </>
  );
}
