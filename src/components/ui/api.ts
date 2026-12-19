"use client";

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Error ${res.status}`);
  return data as T;
}

/** Upload cu progres (fetch nu raporteaza progresul la trimitere). */
export function uploadFile(url: string, file: File, onProgress?: (p: number) => void, headers?: Record<string, string>) {
  return new Promise<unknown>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers ?? {})) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let data: { error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        /* raspunsul bucket-ului S3 e XML sau gol */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else if (xhr.status === 413) reject(new Error("File too large to upload"));
      else reject(new Error(data.error ?? `Error ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Conexiune intrerupta"));
    xhr.send(file);
  });
}

let uploadModeCache: Promise<{ uploadMode: "direct" | "proxy"; maxUploadMb: number }> | null = null;

/** Afla o singura data daca uploadul merge prin server (local) sau direct in bucket (cloud). */
export function uploadConfig() {
  uploadModeCache ??= api<{ uploadMode: "direct" | "proxy"; maxUploadMb: number }>("/api/config").catch(() => ({
    uploadMode: "proxy" as const,
    maxUploadMb: 0,
  }));
  return uploadModeCache;
}

async function sha256Hex(file: File) {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Urca un video in biblioteca.
 * - local: PUT /api/videos/upload (fisierul trece prin server, ca in faza 1)
 * - cloud: fisierul merge direct in bucket (Vercel nu accepta corpuri peste 4.5 MB),
 *   duplicatele sunt oprite inainte de upload dupa sha256 calculat in browser.
 */
export async function uploadVideo(
  file: File,
  meta: { productId?: string; source: string },
  onProgress?: (p: number) => void,
): Promise<{ duplicate: boolean; video?: { id: string } }> {
  const cfg = await uploadConfig();
  if (cfg.uploadMode === "proxy") {
    const qs = new URLSearchParams({ filename: file.name, source: meta.source });
    if (meta.productId) qs.set("productId", meta.productId);
    return (await uploadFile(`/api/videos/upload?${qs}`, file, onProgress)) as { duplicate: boolean; video?: { id: string } };
  }
  if (cfg.maxUploadMb && file.size > cfg.maxUploadMb * 1024 * 1024) {
    throw new Error(`File too large (${Math.round(file.size / 1048576)} MB). Limita e ${cfg.maxUploadMb} MB.`);
  }
  onProgress?.(0.01);
  const sha256 = await sha256Hex(file);
  const contentType = file.type || "video/mp4";
  const prep = await api<{ duplicate: boolean; video?: { id: string }; id?: string; key?: string; url?: string; contentType?: string }>(
    "/api/videos/upload/direct",
    { method: "POST", json: { filename: file.name, sha256, size: file.size, contentType } },
  );
  if (prep.duplicate) return { duplicate: true, video: prep.video };
  await uploadFile(prep.url!, file, (p) => onProgress?.(0.02 + p * 0.96), { "Content-Type": prep.contentType ?? contentType });
  return api<{ duplicate: boolean; video?: { id: string } }>("/api/videos/upload/direct", {
    method: "PATCH",
    json: { id: prep.id, key: prep.key, filename: file.name, sha256, productId: meta.productId || null, source: meta.source },
  });
}
