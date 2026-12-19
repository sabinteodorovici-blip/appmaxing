import Link from "next/link";
import { Film, Rocket, Upload, Users } from "lucide-react";
import { PageHeader, Card, CardHeader, Stat, EmptyState } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { StatusBadge, PlatformBadge } from "@/components/ui/badge";
import { listVideos } from "@/server/services/videos";
import { listRenders, renderStats } from "@/server/services/renders";
import { listPages } from "@/server/services/pages";
import { listProducts } from "@/server/services/products";
import { queueStats } from "@/server/services/posts";
import { fileUrl } from "@/server/config";
import { formatDuration, timeAgo } from "@/lib/utils";

export default async function HomePage() {
  const [videos, renders, stats, pages, products] = await Promise.all([
    listVideos(),
    listRenders({ limit: 8 }),
    renderStats(),
    listPages(),
    listProducts(),
  ]);
  const q = (await queueStats()).byStatus;

  return (
    <>
      <PageHeader
        title={<>Salut, Sabin <span className="text-volt">.</span></>}
        subtitle="Importa videouri, pune hook-uri si subtitrari, apoi genereaza cate o varianta unica pentru fiecare Pagina."
        action={
          <>
            <LinkButton href="/library" variant="secondary"><Upload className="h-4 w-4" /> Importa video</LinkButton>
            <LinkButton href="/editor" variant="primary">Deschide editorul</LinkButton>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Videouri in biblioteca" value={videos.length} hint={`${products.length} produse active`} />
        <Stat label="Randari gata" value={stats.done ?? 0} accent hint={`${(stats.queued ?? 0) + (stats.running ?? 0)} in lucru`} />
        <Stat label="Pagini" value={pages.filter((p) => p.active).length} hint={`${pages.length} in total`} />
        <Stat label="Postari programate" value={q.scheduled ?? 0} hint={`${q.published ?? 0} publicate · ${(stats.error ?? 0) + (q.failed ?? 0)} erori`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Ultimele videouri" action={<Link href="/library" className="text-[13px] text-volt hover:underline">Toate</Link>} />
          {videos.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={<Film className="h-5 w-5" />} title="Biblioteca e goala" text="Trage primele clipuri in Biblioteca. Le import, le fac proxy si le transcriu automat."
                action={<LinkButton href="/library" variant="primary">Importa</LinkButton>} />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 p-5 sm:grid-cols-4 xl:grid-cols-6">
              {videos.slice(0, 12).map((v) => (
                <Link key={v.id} href={`/library/${v.id}`} className="group">
                  <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-bg-soft">
                    {v.thumbPath && <img src={fileUrl(v.thumbPath)!} alt="" className="h-full w-full object-cover transition group-hover:scale-105" />}
                    <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] tabular-nums">{formatDuration(v.durationMs)}</span>
                  </div>
                  <div className="mt-1.5 truncate text-xs text-muted group-hover:text-fg">{v.title}</div>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Randari recente" action={<Link href="/renders" className="text-[13px] text-volt hover:underline">Toate</Link>} />
          {renders.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={<Rocket className="h-5 w-5" />} title="Nicio randare inca" text="Din editor apesi Randeaza sau Genereaza pentru toate Paginile." />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {renders.map(({ render: r, pageName, platform, editName }) => (
                <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="h-12 w-7 shrink-0 overflow-hidden rounded bg-bg-soft">
                    {r.thumbPath && <img src={fileUrl(r.thumbPath)!} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{editName}</div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-subtle">
                      <PlatformBadge platform={platform} /> {pageName ?? "fara variatie"} · {timeAgo(r.createdAt)}
                    </div>
                  </div>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {pages.length === 0 && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-violet/15 p-2 text-[#a996ff]"><Users className="h-5 w-5" /></div>
            <div>
              <div className="font-medium">Adauga Paginile tale</div>
              <div className="text-sm text-muted">Fiecare Pagina primeste o varianta unica a fiecarui video.</div>
            </div>
          </div>
          <LinkButton href="/pages" variant="violet">Adauga Pagini</LinkButton>
        </Card>
      )}
    </>
  );
}
