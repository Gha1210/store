import { handle } from "@/server/router";

/**
 * Where the store API runs. Normally inside this same Next.js process (src/server): nothing to set.
 * Set BACKEND_URL only to send the calls to a separately running API instead.
 */
export const BACKEND_URL = process.env.BACKEND_URL ?? "";
export const TOKEN_COOKIE = "store_token";

/** Calls the store API; `path` starts with /api/. Server-side only. */
export async function backendFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (BACKEND_URL) return backendFetch(`${path}`, init);
  const { cache: _cache, ...rest } = init; // caching options mean nothing for an in-process call
  void _cache;
  return handle(new Request(`http://store.internal${path}`, rest));
}
