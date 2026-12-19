/**
 * STUB TEMPORAR. Implementarea reala a scheduler-ului (composer + calendar + esalonare anti-spam)
 * se construieste pe branch-ul claude/project-thread-jafbu7 si inlocuieste acest fisier la merge.
 * Semnaturile de mai jos sunt contractul convenit; serverul MCP (src/server/mcp) le foloseste.
 * La conflict de merge pe acest fisier: pastreaza versiunea de pe branch-ul scheduler-ului.
 */

export type PostSchedule =
  | { mode: "auto"; startAt?: number }
  | { mode: "manual"; times: Record<string, number> }
  | { mode: "draft" };

export type CreatePostInput = {
  editId?: string;
  videoId?: string;
  renderId?: string;
  pageIds: string[] | "all";
  caption: string;
  hashtags?: string[];
  firstComment?: string | null;
  title?: string;
  schedule: PostSchedule;
};

export type PostDetail = Record<string, unknown> & { id: string; status: string };
export type PostFilter = { status?: string; pageId?: string; from?: number; to?: number; limit?: number };

const NOT_READY =
  "Scheduler-ul nu e inca instalat in aceasta versiune (se construieste in paralel). Randarile merg; programarea postarilor devine disponibila dupa merge.";

function notReady(): never {
  throw new Error(NOT_READY);
}

export function createPost(input: CreatePostInput): PostDetail {
  void input;
  return notReady();
}
export function previewPost(input: CreatePostInput): { slots: Array<{ pageId: string; pageName: string; at: number; caption: string }> } {
  void input;
  return notReady();
}
export function suggestSlots(pageIds: string[] | "all", opts?: { startAt?: number }): Array<{ pageId: string; at: number }> {
  void pageIds;
  void opts;
  return notReady();
}
export function listPosts(filter?: PostFilter): PostDetail[] {
  void filter;
  return [];
}
export function getPost(id: string): PostDetail | null {
  void id;
  return null;
}
export function cancelPost(id: string): void {
  void id;
  notReady();
}
export function deletePost(id: string): void {
  void id;
  notReady();
}
export function rescheduleTarget(targetId: string, at: number): void {
  void targetId;
  void at;
  notReady();
}
export function cancelTarget(id: string): void {
  void id;
  notReady();
}
export function retryTarget(id: string): void {
  void id;
  notReady();
}
export function publishTargetNow(id: string): void {
  void id;
  notReady();
}
