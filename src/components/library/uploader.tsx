"use client";
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud } from "lucide-react";
import { api, uploadVideo } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { Progress } from "@/components/ui/badge";
import { Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

type Item = { name: string; progress: number; state: "uploading" | "done" | "dup" | "error"; error?: string };

export function Uploader({ products, defaultProductId, workspaceId, workspaceName }: {
  products: Array<{ id: string; name: string }>; defaultProductId?: string; workspaceId?: string | null; workspaceName?: string | null;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [productId, setProductId] = useState(defaultProductId ?? "");
  const [source, setSource] = useState("upload");
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const toast = useToast();

  const upload = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(f.name));
      if (!list.length) return toast("Pick video files (mp4, mov, webm)", "error");
      const start = items.length;
      setItems((x) => [...x, ...list.map((f) => ({ name: f.name, progress: 0, state: "uploading" as const }))]);
      // Cate doua in paralel, ca sa nu sufoce discul.
      let next = 0;
      const worker = async () => {
        while (next < list.length) {
          const i = next++;
          const f = list[i];
          const idx = start + i;
          try {
            const r = await uploadVideo(f, { productId, source }, (p) =>
              setItems((x) => x.map((it, j) => (j === idx ? { ...it, progress: p } : it))),
            );
            // Clipurile urcate dintr-un workspace intra direct in el.
            if (workspaceId && r.video?.id) await api("/api/content/media", { method: "POST", json: { videoIds: [r.video.id], workspaceId } }).catch(() => {});
            setItems((x) => x.map((it, j) => (j === idx ? { ...it, progress: 1, state: r.duplicate ? "dup" : "done" } : it)));
          } catch (e) {
            setItems((x) => x.map((it, j) => (j === idx ? { ...it, state: "error", error: (e as Error).message } : it)));
          }
          router.refresh();
        }
      };
      await Promise.all([worker(), worker()]);
    },
    [items.length, productId, source, router, toast, workspaceId],
  );

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        className={cn("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition",
          drag ? "border-volt bg-volt/5" : "border-border-strong hover:border-volt/50 hover:bg-card/50")}>
        <UploadCloud className={cn("h-8 w-8", drag ? "text-volt" : "text-muted")} />
        <div className="mt-3 font-medium">Drop videos here or click to choose</div>
        <div className="mt-1 text-xs text-subtle">MP4, MOV, WEBM · as many as you like · duplicates are detected automatically{workspaceName ? ` · goes into ${workspaceName}` : ""}</div>
        <input ref={input} type="file" multiple accept="video/*" className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">Link to product:</span>
        <Select value={productId} onChange={(e) => setProductId(e.target.value)} className="h-9 w-56">
          <option value="">No product</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <span className="text-muted">Source:</span>
        <Select value={source} onChange={(e) => setSource(e.target.value)} className="h-9 w-40">
          <option value="upload">Upload</option>
          <option value="higgsfield">Higgsfield</option>
          <option value="ugc">UGC</option>
          <option value="other">Other</option>
        </Select>
      </div>
      {items.length > 0 && (
        <ul className="mt-4 space-y-2">
          {items.slice(-8).map((it, i) => (
            <li key={i} className="flex items-center gap-3 rounded-lg border border-border bg-card/60 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{it.name}</span>
              {it.state === "uploading" && <Progress value={it.progress} className="w-40" />}
              {it.state === "done" && <span className="text-xs text-ok">Imported, processing</span>}
              {it.state === "dup" && <span className="text-xs text-warn">Already in the library</span>}
              {it.state === "error" && <span className="text-xs text-danger">{it.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
