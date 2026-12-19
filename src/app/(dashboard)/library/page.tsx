import Link from "next/link";
import { Suspense } from "react";
import { Captions, Film, Rocket, Scissors } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Uploader } from "@/components/library/uploader";
import { LibraryFilters } from "@/components/library/filters";
import { AutoRefresh } from "@/components/library/auto-refresh";
import { allTags, listVideos, type VideoFilter } from "@/server/services/videos";
import { listProducts } from "@/server/services/products";
import { fileUrl } from "@/server/config";
import { formatDuration } from "@/lib/utils";

export const metadata = { title: "Biblioteca" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filter: VideoFilter = { q: sp.q, productId: sp.productId, source: sp.source, tag: sp.tag, status: sp.status as VideoFilter["status"] };
  const [videos, products, tags] = await Promise.all([listVideos(filter), listProducts(), allTags()]);
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const busy = videos.some((v) => v.status === "importing");

  return (
    <>
      <AutoRefresh active={busy} />
      <PageHeader title="Biblioteca video" subtitle={`${videos.length} videouri · import, proxy si transcriere automate`} />
      <Uploader products={products} />
      <div className="mt-8 mb-4">
        <Suspense>
          <LibraryFilters products={products} tags={tags} />
        </Suspense>
      </div>
      {videos.length === 0 ? (
        <EmptyState icon={<Film className="h-5 w-5" />} title="Niciun video gasit" text="Importa clipuri sau schimba filtrele." />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {videos.map((v) => (
            <Link key={v.id} href={`/library/${v.id}`} className="group rounded-xl border border-border bg-card/70 p-2 transition hover:border-border-strong hover:bg-card-hover">
              <div className="relative aspect-[9/16] overflow-hidden rounded-lg bg-bg-soft">
                {v.thumbPath ? (
                  <img src={fileUrl(v.thumbPath)!} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]" />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-subtle">{v.status === "error" ? "Eroare" : "Se proceseaza..."}</div>
                )}
                <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] tabular-nums">{formatDuration(v.durationMs)}</span>
                {v.status !== "ready" && <span className="absolute left-1.5 top-1.5"><StatusBadge status={v.status} /></span>}
              </div>
              <div className="px-1 pb-1 pt-2">
                <div className="truncate text-sm font-medium">{v.title}</div>
                <div className="mt-0.5 truncate text-xs text-subtle">{v.productId ? productName.get(v.productId) : "Fara produs"}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {v.hasTranscript && <Badge tone="volt"><Captions className="h-3 w-3" />Text</Badge>}
                  {v.editCount > 0 && <Badge tone="violet"><Scissors className="h-3 w-3" />{v.editCount}</Badge>}
                  {v.renderCount > 0 && <Badge tone="ok"><Rocket className="h-3 w-3" />{v.renderCount}</Badge>}
                  {v.width && v.height && <Badge>{v.width}x{v.height}</Badge>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
