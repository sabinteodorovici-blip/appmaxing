import type { Job } from "../queue";

export type JobContext = {
  job: Job;
  signal: AbortSignal;
  progress: (p: number) => void;
};
