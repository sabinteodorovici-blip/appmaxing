import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { speedAudioFilters } from "@/server/media/graph";

const RATE = 16000;

/** Ritm de ton cu pauze: la viteza schimbata, atempo muta sau dubleaza bucati din el. */
function pcm(seconds: number, filters: string[]): Int16Array {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-audio-")), "a.pcm");
  const src = `aevalsrc='0.5*sin(2*PI*440*t)*exp(-18*mod(t,0.25))+0.2*sin(2*PI*97*t)':s=44100:d=${seconds}`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", src, "-af", [...filters, `aresample=${RATE}`].join(","), "-ac", "1", "-f", "s16le", file]);
  const b = fs.readFileSync(file);
  return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

/** Potrivirea formei de unda cu originalul, citit la viteza noua. */
function match(speed: number, filters: string[]): number {
  const a = pcm(6, []);
  const b = pcm(6, filters);
  let xy = 0, xx = 0, yy = 0;
  for (let i = 800; i < b.length - 800; i++) {
    const p = i * speed;
    const k = Math.floor(p);
    if (k + 1 >= a.length) break;
    const x = a[k] + (a[k + 1] - a[k]) * (p - k);
    xy += x * b[i];
    xx += x * x;
    yy += b[i] * b[i];
  }
  return xy / Math.sqrt(xx * yy);
}

describe("sunetul variantelor", () => {
  it("nu atinge sunetul la viteza 1", () => {
    expect(speedAudioFilters(1)).toEqual([]);
  });

  it.each([0.97, 0.985, 1.015, 1.03])("viteza %s: sunetul ramane intreg, fara bucati taiate sau lipite", (speed) => {
    expect(match(speed, speedAudioFilters(speed))).toBeGreaterThan(0.99);
    expect(match(speed, [`atempo=${speed}`])).toBeLessThan(0.9);
    expect(pcm(6, speedAudioFilters(speed)).length / RATE).toBeCloseTo(6 / speed, 1);
  });

  it("la schimbari mari de viteza pastreaza inaltimea vocii", () => {
    expect(speedAudioFilters(1.5)).toEqual(["atempo=1.5"]);
  });
});
