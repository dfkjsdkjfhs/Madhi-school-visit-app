import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";

export const uuid = z.string().uuid();

export function jsonError(message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/** Maps PostgREST / Postgres errors from RPCs to HTTP responses. */
export function dbError(error: { message: string; code?: string }) {
  if (error.code === "42501") return jsonError(error.message, 403);
  if (error.code === "P0002") return jsonError(error.message, 404);
  if (error.code === "P0001") return jsonError(error.message, 422);
  return jsonError("Database request failed. Please try again.", 500, { detail: error.message });
}

export async function readJson<T>(req: Request, schema: z.ZodType<T>): Promise<{ data: T } | { response: NextResponse }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { response: jsonError("Invalid JSON body", 400) };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { response: jsonError("Invalid request", 400, { issues: parsed.error.issues }) };
  return { data: parsed.data };
}
