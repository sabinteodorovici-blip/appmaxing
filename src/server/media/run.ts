import { spawn } from "node:child_process";

export type RunOptions = {
  signal?: AbortSignal;
  onStdoutLine?: (line: string) => void;
  onStderrLine?: (line: string) => void;
  cwd?: string;
};

export class CommandError extends Error {
  constructor(
    message: string,
    public readonly code: number | null,
    public readonly stderr: string,
  ) {
    super(message);
  }
}

/** Ruleaza un program extern, fara shell. Returneaza stdout. */
export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cmd, args, { cwd: opts.cwd, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      reject(e);
      return;
    }
    let out = "";
    let err = "";
    let outBuf = "";
    let errBuf = "";
    const onAbort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (d: Buffer) => {
      const s = d.toString();
      out += s;
      if (opts.onStdoutLine) {
        outBuf += s;
        const lines = outBuf.split("\n");
        outBuf = lines.pop() ?? "";
        lines.forEach((l) => opts.onStdoutLine!(l));
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      const s = d.toString();
      err += s;
      if (err.length > 200_000) err = err.slice(-100_000);
      if (opts.onStderrLine) {
        errBuf += s;
        const lines = errBuf.split(/\r|\n/);
        errBuf = lines.pop() ?? "";
        lines.forEach((l) => opts.onStderrLine!(l));
      }
    });
    child.on("error", (e: NodeJS.ErrnoException) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (e.code === "ENOENT") {
        reject(new CommandError(`Programul "${cmd}" nu a fost gasit. Ruleaza scripts/setup-mac.sh.`, null, ""));
      } else reject(e);
    });
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted) return reject(new CommandError("Anulat", code, err));
      if (code === 0) resolve(out);
      else {
        const tail = err.trim().split("\n").slice(-8).join("\n");
        reject(new CommandError(`${cmd} a esuat (cod ${code}): ${tail}`, code, err));
      }
    });
  });
}
