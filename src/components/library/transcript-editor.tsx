"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import type { Word } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Transcript editabil cuvant cu cuvant. Click pe cuvant = sari in video; dublu click = editezi textul.
 * Un cuvant gol se sterge la salvare.
 */
export function TranscriptEditor({ videoId, words: initial, edited, videoSelector }: {
  videoId: string; words: Word[]; edited: boolean; videoSelector: string;
}) {
  const [words, setWords] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [editing, setEditing] = useState<number | null>(null);
  const router = useRouter();
  const toast = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = document.querySelector<HTMLVideoElement>(videoSelector);
    videoRef.current = el;
    if (!el) return;
    const onTime = () => {
      const t = el.currentTime * 1000;
      setCurrent(words.findIndex((w) => t >= w.start && t < w.end));
    };
    el.addEventListener("timeupdate", onTime);
    return () => el.removeEventListener("timeupdate", onTime);
  }, [videoSelector, words]);

  const update = (i: number, text: string) => {
    setWords((ws) => ws.map((w, j) => (j === i ? { ...w, text } : w)));
    setDirty(true);
  };

  const save = async () => {
    try {
      await api(`/api/videos/${videoId}/transcript`, { method: "PUT", json: { words } });
      setDirty(false);
      toast("Transcript salvat. Randarile noi folosesc textul corectat.");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const reset = async () => {
    if (!confirm("Renunti la corecturi si revii la textul Whisper?")) return;
    await api(`/api/videos/${videoId}/transcript`, { method: "PUT", json: { words: null } });
    router.refresh();
    location.reload();
  };

  const retranscribe = async () => {
    if (!confirm("Rulez Whisper din nou? Corecturile manuale se pierd.")) return;
    await api(`/api/videos/${videoId}/transcribe`, { method: "POST" });
    toast("Transcriere pornita");
    router.refresh();
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Click = sari la cuvant · dublu click = corecteaza · gol = sterge</p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={retranscribe}><Wand2 className="h-3.5 w-3.5" /> Retranscrie</Button>
          {edited && <Button size="sm" variant="ghost" onClick={reset}><RotateCcw className="h-3.5 w-3.5" /> Textul original</Button>}
          <Button size="sm" variant="primary" onClick={save} disabled={!dirty}>Salveaza corecturile</Button>
        </div>
      </div>
      <div className="max-h-[420px] overflow-y-auto rounded-lg border border-border bg-bg-soft p-4 leading-9">
        {words.map((w, i) =>
          editing === i ? (
            <input key={i} autoFocus defaultValue={w.text}
              className="mx-0.5 w-28 rounded border border-volt bg-card px-1.5 py-0.5 text-sm outline-none"
              onBlur={(e) => { update(i, e.target.value); setEditing(null); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setEditing(null);
              }} />
          ) : (
            <button key={i} type="button"
              onClick={() => { if (videoRef.current) videoRef.current.currentTime = w.start / 1000 + 0.01; }}
              onDoubleClick={() => setEditing(i)}
              title={`${(w.start / 1000).toFixed(2)}s`}
              className={cn("mx-0.5 rounded px-1 py-0.5 text-[15px] transition",
                i === current ? "bg-volt text-[#0E0F14]" : "hover:bg-card-hover",
                !w.text.trim() && "line-through opacity-40")}>
              {w.text || "(sters)"}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
