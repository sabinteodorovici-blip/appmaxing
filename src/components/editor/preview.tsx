"use client";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { TemplateSpec, HookItem } from "@/lib/template-schema";
import type { VariantParams } from "@/lib/variant";
import type { Word } from "@/lib/types";
import { cropRect, OUT_H, OUT_W } from "@/lib/crop";
import { groupLines, mapWords } from "@/lib/captions";
import { BLOCK_GAP, LEFT_X, splitBlocks } from "@/lib/hook-blocks";
import { cn } from "@/lib/utils";

export type PreviewHandle = { seekOutput: (ms: number) => void; video: HTMLVideoElement | null };

type Props = {
  videoUrl: string | null;
  posterUrl: string | null;
  srcW: number;
  srcH: number;
  durationMs: number;
  spec: TemplateSpec;
  hooks: HookItem[];
  hookTexts?: Record<string, string>;
  words: Word[];
  trimStartMs: number;
  trimEndMs: number | null;
  variant?: VariantParams | null;
  logoUrl: string | null;
  width?: number;
  onTime?: (outputMs: number) => void;
};

/**
 * Preview aproximativ al randarii: aceleasi coordonate (1080x1920 scalat), aceleasi fonturi,
 * aceeasi grupare a subtitrarilor. Fisierul final il produce ffmpeg.
 */
export const Preview = forwardRef<PreviewHandle, Props>(function Preview(p, ref) {
  // Pe ecrane inguste (telefon) preview-ul se micsoreaza la latimea disponibila; textul se scaleaza la fel.
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState<number | null>(null);
  useEffect(() => {
    const parent = box.current?.parentElement;
    if (!parent) return;
    const measure = () => setAvail(parent.clientWidth - parseFloat(getComputedStyle(parent).paddingLeft) - parseFloat(getComputedStyle(parent).paddingRight));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);
  const want = p.width ?? 360;
  const W = avail && avail > 120 ? Math.min(want, Math.floor(avail)) : want;
  const H = Math.round((W * OUT_H) / OUT_W);
  const s = H / OUT_H;
  const v = p.variant;
  const speed = v?.speed ?? 1;
  const trimStart = p.trimStartMs + (v?.trimStartMs ?? 0);
  const trimEnd = Math.max(trimStart + 500, (p.trimEndMs ?? p.durationMs) - (v?.trimEndMs ?? 0));
  const outDur = (trimEnd - trimStart) / speed;

  const video = useRef<HTMLVideoElement>(null);
  const [srcMs, setSrcMs] = useState(trimStart);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const outMs = Math.max(0, (srcMs - trimStart) / speed);

  useImperativeHandle(ref, () => ({
    seekOutput: (ms: number) => {
      if (video.current) video.current.currentTime = (trimStart + ms * speed) / 1000;
    },
    video: video.current,
  }));

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.playbackRate = speed;
    let raf = 0;
    const loop = () => {
      const t = el.currentTime * 1000;
      if (t >= trimEnd || t < trimStart - 50) {
        el.currentTime = trimStart / 1000;
      }
      setSrcMs(el.currentTime * 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [speed, trimStart, trimEnd]);

  const onTime = useRef(p.onTime);
  onTime.current = p.onTime;
  useEffect(() => onTime.current?.(outMs), [outMs]);

  const lines = useMemo(() => {
    const ws = mapWords(p.words, trimStart, trimEnd, speed);
    return groupLines(ws, p.spec.captions.maxWords, p.spec.captions.maxLineMs);
  }, [p.words, trimStart, trimEnd, speed, p.spec.captions.maxWords, p.spec.captions.maxLineMs]);

  const zoom = Math.max(1, p.spec.crop.zoom * (v?.zoom ?? 1));
  const ox = Math.max(-1, Math.min(1, p.spec.crop.offsetX + (v?.offsetX ?? 0)));
  const oy = Math.max(-1, Math.min(1, p.spec.crop.offsetY + (v?.offsetY ?? 0)));
  const filter = v ? `brightness(${1 + v.brightness}) contrast(${v.contrast}) saturate(${v.saturation})` : undefined;

  let videoStyle: CSSProperties;
  if (p.spec.crop.mode === "blurpad") {
    const fit = Math.min(W / p.srcW, H / p.srcH) * zoom;
    const vw = p.srcW * fit;
    const vh = p.srcH * fit;
    videoStyle = { position: "absolute", width: vw, height: vh, left: ((W - vw) / 2) * (1 + ox), top: ((H - vh) / 2) * (1 + oy) };
  } else {
    const r = cropRect(p.srcW, p.srcH, zoom, ox, oy);
    const k = W / r.w;
    videoStyle = { position: "absolute", width: p.srcW * k, height: p.srcH * k, left: -r.x * k, top: -r.y * k, maxWidth: "none" };
  }

  const hs = p.spec.hook;
  const activeHooks = hs.enabled
    ? p.hooks.filter((h) => outMs >= h.startMs && outMs < (h.endMs ?? outDur))
    : [];
  const cs = p.spec.captions;
  const line = cs.enabled ? lines.find((l) => outMs >= l.start && outMs < l.end) : undefined;
  const activeWord = line ? line.words.findIndex((w, i) => outMs >= (i === 0 ? line.start : w.start) && outMs < (i === line.words.length - 1 ? line.end : line.words[i + 1].start)) : -1;
  const hl = v?.captionHighlight ?? cs.highlightColor;

  const stroke = (w: number, color: string): CSSProperties =>
    w > 0 ? { WebkitTextStroke: `${w * 2 * s}px ${color}`, paintOrder: "stroke fill" } : {};

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  return (
    <div ref={box} style={{ width: W, maxWidth: "100%" }}>
      <div className="relative overflow-hidden rounded-xl bg-black ring-1 ring-border-strong" style={{ width: W, height: H }} onClick={toggle}>
        {p.spec.crop.mode === "blurpad" && p.posterUrl && (
          <img src={p.posterUrl} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-80 blur-2xl brightness-75" />
        )}
        <div className="absolute inset-0" style={{ transform: v?.mirror ? "scaleX(-1)" : undefined, filter }}>
          {p.videoUrl && (
            <video ref={video} src={p.videoUrl} poster={p.posterUrl ?? undefined} muted={muted} playsInline loop={false} preload="auto"
              style={videoStyle} onLoadedMetadata={(e) => (e.currentTarget.currentTime = trimStart / 1000)} />
          )}
        </div>

        {p.logoUrl && p.spec.logo.enabled && (
          <img src={p.logoUrl} alt="" className="pointer-events-none absolute"
            style={{
              width: (OUT_W * p.spec.logo.sizePct * s) / 100,
              opacity: p.spec.logo.opacity,
              [p.spec.logo.corner.startsWith("t") ? "top" : "bottom"]: p.spec.logo.margin * s,
              [p.spec.logo.corner.endsWith("l") ? "left" : "right"]: p.spec.logo.margin * s,
            }} />
        )}

        {activeHooks.map((h) => {
          const text = (p.hookTexts?.[h.id] ?? h.text) || "";
          const age = outMs - h.startMs;
          const anim: CSSProperties =
            hs.animation === "pop" ? { transform: `scale(${age < 160 ? 0.7 + (age / 160) * 0.38 : age < 260 ? 1.08 - ((age - 160) / 100) * 0.08 : 1})` }
            : hs.animation === "fade" ? { opacity: Math.min(1, age / 220) }
            : hs.animation === "slide" ? { transform: `translateY(${Math.max(0, 1 - age / 240) * 90 * s}px)`, opacity: Math.min(1, age / 180) }
            : {};
          const [first, ...rest] = splitBlocks(text);
          const left = h.align === "left";
          const textStyle: CSSProperties = {
                  fontFamily: `"${hs.font}"`, fontSize: hs.size * s, lineHeight: 1.18, color: hs.color,
                  textTransform: hs.uppercase ? "uppercase" : "none", whiteSpace: "pre-wrap",
                  ...(hs.box
                    ? { background: hexA(hs.boxColor, hs.boxOpacity), padding: `${hs.boxPadding * s * 0.6}px ${hs.boxPadding * s}px`, borderRadius: 4 * s, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }
                    : { ...stroke(hs.outlineWidth, hs.outlineColor), textShadow: hs.shadow ? `0 ${hs.shadow * s * 2}px ${hs.shadow * s * 2}px rgba(0,0,0,.6)` : undefined }),
                };
          return (
            <div key={h.id} className={cn("pointer-events-none absolute left-0 right-0 flex", left ? "justify-start" : "justify-center")}
              style={{ top: (h.y ?? hs.y) * H, transform: "translateY(-50%)", paddingLeft: left ? LEFT_X * s : undefined }}>
              <div style={{ maxWidth: (W * hs.maxWidthPct) / 100, textAlign: left ? "left" : "center", ...anim }}>
                <span style={textStyle}>{first ?? ""}</span>
              </div>
              {rest.length > 0 && (
                <div className="absolute flex flex-col" style={{ top: `calc(100% + ${BLOCK_GAP * H}px)`, left: LEFT_X * s, gap: BLOCK_GAP * H, maxWidth: (W * hs.maxWidthPct) / 100 }}>
                  {rest.map((t, k) => <span key={k} style={textStyle}>{t}</span>)}
                </div>
              )}
            </div>
          );
        })}

        {line && (
          <div className="pointer-events-none absolute left-0 right-0 flex justify-center" style={{ top: cs.y * H, transform: "translateY(-50%)" }}>
            <div style={{
              maxWidth: (W * cs.maxWidthPct) / 100, textAlign: "center", fontFamily: `"${cs.font}"`, fontSize: cs.size * s, lineHeight: 1.2,
              color: cs.color, textTransform: cs.uppercase ? "uppercase" : "none", ...stroke(cs.outlineWidth, cs.outlineColor),
              transform: cs.pop && outMs - line.start < 90 ? `scale(${0.88 + ((outMs - line.start) / 90) * 0.12})` : undefined,
            }}>
              {line.words.map((w, i) => (
                <span key={i} style={{ color: i === activeWord ? hl : undefined }}>{w.text}{i < line.words.length - 1 ? " " : ""}</span>
              ))}
            </div>
          </div>
        )}
        {!playing && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-full bg-black/50 p-3 backdrop-blur"><Play className="h-6 w-6 fill-white text-white" /></div>
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button onClick={toggle} className="rounded-md p-1.5 text-muted hover:bg-card hover:text-fg">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
        <button onClick={() => setMuted((m) => !m)} className="rounded-md p-1.5 text-muted hover:bg-card hover:text-fg">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
        <input type="range" min={0} max={Math.round(outDur)} value={Math.round(outMs)} className="flex-1"
          onChange={(e) => { if (video.current) video.current.currentTime = (trimStart + Number(e.target.value) * speed) / 1000; }} />
        <span className={cn("w-20 text-right font-mono text-[11px] tabular-nums text-muted")}>{(outMs / 1000).toFixed(1)} / {(outDur / 1000).toFixed(1)}s</span>
      </div>
    </div>
  );
});

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
