import type { TemplateSpec } from "@/lib/template-schema";

/** Miniatura statica a unui template: hook + o linie de subtitrare pe un cadru 9:16. */
export function TemplateSwatch({ spec, thumbUrl }: { spec: TemplateSpec; thumbUrl?: string | null }) {
  const W = 150;
  const s = W / 1080;
  const H = 1920 * s;
  const h = spec.hook;
  const c = spec.captions;
  const stroke = (w: number, col: string) => (w > 0 ? { WebkitTextStroke: `${w * 2 * s}px ${col}`, paintOrder: "stroke fill" as const } : {});
  return (
    <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-[#2a2f3d] to-[#12131a]" style={{ width: W, height: H }}>
      {thumbUrl && <img src={thumbUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />}
      {h.enabled && (
        <div className="absolute left-0 right-0 flex justify-center" style={{ top: h.y * H, transform: "translateY(-50%)" }}>
          <span style={{
            fontFamily: `"${h.font}"`, fontSize: h.size * s, color: h.color, lineHeight: 1.15, textAlign: "center", maxWidth: (W * h.maxWidthPct) / 100,
            textTransform: h.uppercase ? "uppercase" : "none",
            ...(h.box ? { background: h.boxColor, padding: `${h.boxPadding * s * 0.6}px ${h.boxPadding * s}px`, borderRadius: 2 } : stroke(h.outlineWidth, h.outlineColor)),
          }}>This changed everything</span>
        </div>
      )}
      {c.enabled && (
        <div className="absolute left-0 right-0 text-center" style={{ top: c.y * H, transform: "translateY(-50%)", fontFamily: `"${c.font}"`, fontSize: c.size * s, color: c.color, textTransform: c.uppercase ? "uppercase" : "none", ...stroke(c.outlineWidth, c.outlineColor) }}>
          look <span style={{ color: c.highlightColor }}>at</span> this
        </div>
      )}
    </div>
  );
}
