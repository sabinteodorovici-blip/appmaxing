import { config } from "../config";
import { run } from "./run";

export type ProbeResult = {
  width: number;
  height: number;
  durationMs: number;
  fps: number;
  hasAudio: boolean;
  rotation: number;
};

function parseRate(r?: string) {
  if (!r) return 0;
  const [a, b] = r.split("/").map(Number);
  return b ? a / b : a;
}

export async function probe(file: string): Promise<ProbeResult> {
  const out = await run(config.ffprobe, [
    "-v", "error",
    "-print_format", "json",
    "-show_format",
    "-show_streams",
    file,
  ]);
  const j = JSON.parse(out) as {
    streams: Array<{
      codec_type: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      duration?: string;
      tags?: Record<string, string>;
      side_data_list?: Array<{ rotation?: number }>;
    }>;
    format: { duration?: string };
  };
  const v = j.streams.find((s) => s.codec_type === "video");
  if (!v || !v.width || !v.height) throw new Error("Fisierul nu contine o pista video");
  const rotation = Math.abs(
    Number(v.side_data_list?.find((d) => d.rotation != null)?.rotation ?? v.tags?.rotate ?? 0),
  );
  const swap = rotation === 90 || rotation === 270;
  const dur = Number(j.format.duration ?? v.duration ?? 0);
  return {
    width: swap ? v.height : v.width,
    height: swap ? v.width : v.height,
    durationMs: Math.round(dur * 1000),
    fps: Math.round((parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate) || 30) * 100) / 100,
    hasAudio: j.streams.some((s) => s.codec_type === "audio"),
    rotation,
  };
}
