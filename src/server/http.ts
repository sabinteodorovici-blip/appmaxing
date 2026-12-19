import { NextResponse } from "next/server";
import { ZodError } from "zod";

/** Raspuns JSON. Primeste direct si promisiuni (functiile din services sunt async). */
export async function ok<T>(data: T | Promise<T>, init?: ResponseInit) {
  return NextResponse.json(await data, init);
}

export function err(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Ruleaza handler-ul si transforma erorile in JSON lizibil. */
export async function handle(fn: () => Promise<Response> | Response) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ZodError) {
      return err(e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 422);
    }
    console.error(e);
    return err((e as Error).message ?? "Eroare", 500);
  }
}

export async function body<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}
