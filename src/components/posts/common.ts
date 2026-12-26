export type TargetRow = {
  target: {
    id: string; postId: string; pageId: string; renderId: string | null; caption: string; scheduledAt: number | null;
    status: string; attempts: number; externalId: string | null; externalUrl: string | null; error: string | null;
    publishedAt: number | null; publisher: string | null;
  };
  pageName: string;
  platform: string;
  aiInfluencer?: boolean;
  timezone: string;
  renderStatus: string | null;
  renderThumbUrl: string | null;
  renderUrl: string | null;
  postTitle?: string;
  videoThumbUrl?: string | null;
};

export type PostDetail = {
  post: { id: string; title: string; caption: string; hashtags: string[]; firstComment: string | null; status: string; createdAt: number; editId: string | null };
  edit: { id: string; name: string } | null;
  videoThumbUrl: string | null;
  targets: TargetRow[];
};

export const STATUS_COLOR: Record<string, string> = {
  draft: "border-border-strong bg-card-hover text-muted",
  scheduled: "border-volt/40 bg-volt/10 text-volt",
  publishing: "border-violet/50 bg-violet/20 text-[#b9a8ff]",
  published: "border-ok/40 bg-ok/10 text-ok",
  failed: "border-danger/40 bg-danger/10 text-danger",
  canceled: "border-border bg-transparent text-subtle line-through",
};

export function fmtDateTime(ts: number | null | undefined) {
  if (!ts) return "-";
  return new Date(ts).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function fmtTime(ts: number) {
  return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** Ora locala a Paginii, cand fusul ei difera de cel al browserului. */
export function pageLocalTime(ts: number, tz: string) {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz === local) return null;
  return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }) + ` ${tz.split("/").pop()?.replace("_", " ")}`;
}

/** Valoare pentru <input type="datetime-local"> in ora browserului. */
export function toLocalInput(ts: number) {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(s: string) {
  const t = new Date(s).getTime();
  return Number.isFinite(t) ? t : null;
}

export function relativeIn(ts: number) {
  const d = ts - Date.now();
  const abs = Math.abs(d);
  const s = abs < 3600_000 ? `${Math.max(1, Math.round(abs / 60_000))} min` : abs < 86400_000 ? `${Math.round(abs / 3600_000)} h` : `${Math.round(abs / 86400_000)} days`;
  return d >= 0 ? `in ${s}` : `${s} ago`;
}
