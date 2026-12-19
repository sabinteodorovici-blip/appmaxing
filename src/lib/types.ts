export type Word = {
  text: string;
  start: number; // ms, timp original din video
  end: number; // ms
};

export type JobStatus = "queued" | "running" | "done" | "error" | "canceled";
export type JobType = "ingest" | "transcribe" | "render" | "publish";
