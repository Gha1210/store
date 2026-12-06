import { currentUser, type AuthUser, type Role } from "./auth";
import { tx } from "./db";
import { HttpError, UNEXPECTED, UNREADABLE, errorBody, fromDbError, json } from "./http";
import { validDate } from "./validate";

/**
 * The store API, served inside the Next.js app. Same paths, JSON and Arabic messages as the old
 * Spring Boot backend. handle() takes a web Request and gives back a Response.
 */

export class Ctx {
  readonly url: URL;
  private cachedBody: unknown;
  private bodyRead = false;

  constructor(readonly req: Request, readonly params: Record<string, string>, readonly user: AuthUser | null) {
    this.url = new URL(req.url);
  }

  /** The logged-in user (the route's role rule already made sure there is one). */
  get me(): AuthUser {
    if (!this.user) throw new HttpError(401, "سجّل الدخول أولاً");
    return this.user;
  }

  /** The JSON body; a missing or broken body is the usual 400. */
  async body(): Promise<unknown> {
    if (!this.bodyRead) {
      this.bodyRead = true;
      const text = await this.req.text();
      try {
        this.cachedBody = text.trim() === "" ? undefined : JSON.parse(text);
      } catch {
        this.cachedBody = undefined;
      }
    }
    if (this.cachedBody === undefined || this.cachedBody === null || typeof this.cachedBody !== "object" || Array.isArray(this.cachedBody)) {
      throw new HttpError(400, UNREADABLE);
    }
    return this.cachedBody;
  }

  /** @RequestBody(required = false): undefined when there is no body. */
  async bodyOptional(): Promise<unknown> {
    if (!this.bodyRead) {
      this.bodyRead = true;
      const text = await this.req.text();
      try {
        this.cachedBody = text.trim() === "" ? undefined : JSON.parse(text);
      } catch {
        throw new HttpError(400, UNREADABLE);
      }
    }
    if (this.cachedBody === undefined) return undefined;
    if (this.cachedBody === null || typeof this.cachedBody !== "object" || Array.isArray(this.cachedBody)) {
      throw new HttpError(400, UNREADABLE);
    }
    return this.cachedBody;
  }

  async form(): Promise<FormData> {
    try {
      return await this.req.formData();
    } catch {
      throw new HttpError(400, "لم يتم إرسال ملف");
    }
  }

  /** A path variable that must be a whole number. */
  id(name = "id"): number {
    const v = this.params[name];
    if (!/^-?\d+$/.test(v ?? "") || !Number.isSafeInteger(Number(v))) throw new HttpError(400, "قيمة غير صالحة: " + name);
    return Number(v);
  }

  path(name: string): string {
    return this.params[name];
  }

  /** Optional query text: null when missing. */
  q(name: string): string | null {
    return this.url.searchParams.get(name);
  }

  /** Required query text, like @RequestParam without required = false. */
  qRequired(name: string): string {
    const v = this.url.searchParams.get(name);
    if (v == null) throw new HttpError(400, "Bad Request");
    return v;
  }

  qInt(name: string, fallback: number | null = null): number | null {
    const v = this.url.searchParams.get(name);
    if (v == null || v.trim() === "") return fallback;
    if (!/^\s*[-+]?\d+\s*$/.test(v) || !Number.isSafeInteger(Number(v))) throw new HttpError(400, "قيمة غير صالحة: " + name);
    return Number(v);
  }

  qDate(name: string): string | null {
    const v = this.url.searchParams.get(name);
    if (v == null || v.trim() === "") return null;
    if (!validDate(v.trim())) throw new HttpError(400, "قيمة غير صالحة: " + name);
    return v.trim();
  }

  qBool(name: string, fallback: boolean | null = null): boolean | null {
    const v = this.url.searchParams.get(name);
    if (v == null || v.trim() === "") return fallback;
    const t = v.trim().toLowerCase();
    if (["true", "on", "yes", "1"].includes(t)) return true;
    if (["false", "off", "no", "0"].includes(t)) return false;
    throw new HttpError(400, "قيمة غير صالحة: " + name);
  }

  /** An enum query parameter. */
  qEnum<T extends string>(name: string, values: readonly T[]): T | null {
    const v = this.url.searchParams.get(name);
    if (v == null || v.trim() === "") return null;
    if (!values.includes(v.trim() as T)) throw new HttpError(400, "قيمة غير صالحة: " + name);
    return v.trim() as T;
  }
}

type Handler = (c: Ctx) => Promise<unknown>;
type Route = { method: string; re: RegExp; names: string[]; handler: Handler };

const routes: Route[] = [];

function add(method: string, path: string, handler: Handler) {
  const names: string[] = [];
  const re = new RegExp(
    "^" + path.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_, n) => (names.push(n), "([^/]+)")) + "$",
  );
  routes.push({ method, re, names, handler });
}

export const api = {
  get: (p: string, h: Handler) => add("GET", p, h),
  post: (p: string, h: Handler) => add("POST", p, h),
  put: (p: string, h: Handler) => add("PUT", p, h),
  patch: (p: string, h: Handler) => add("PATCH", p, h),
  delete: (p: string, h: Handler) => add("DELETE", p, h),
};

/** Who may call a path; checked before the path is even matched, like Spring Security. */
function allowed(path: string, method: string, user: AuthUser | null): "ok" | 401 | 403 {
  if (method === "OPTIONS") return "ok";
  if (path === "/api/health" || path === "/api/auth/login" || path.startsWith("/api/public/") || path === "/api/public") return "ok";
  const need = (roles: Role[]) => (!user ? 401 : roles.includes(user.role) ? "ok" : 403);
  if (path.startsWith("/api/customer/") || path === "/api/customer") return need(["CUSTOMER"]);
  if (path.startsWith("/api/admin/") || path === "/api/admin") return need(["ADMIN"]);
  if (path.startsWith("/api/staff/") || path === "/api/staff") return need(["ADMIN", "EMPLOYEE"]);
  return user ? "ok" : 401;
}

function springError(status: number, reason: string, path: string): Response {
  return json({ timestamp: new Date().toISOString(), status, error: reason, path }, status);
}

let ready: Promise<void> | null = null;

/** Registers the modules, runs pending migrations and the admin seeder, once per process. */
export function ensureReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await import("./modules");
      const { migrate } = await import("./migrate");
      await migrate();
      const { seedAdmin } = await import("./seed");
      await seedAdmin();
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/backend(?=\/api\/)/, "");
  const method = req.method.toUpperCase();
  try {
    await ensureReady();
    const user = await currentUser(req);
    const gate = allowed(path, method, user);
    if (gate === 401) return errorBody(401, "سجّل الدخول أولاً");
    if (gate === 403) return errorBody(403, "ليست لديك صلاحية لهذا الإجراء");

    let pathMatched = false;
    // like Spring, a literal path (/orders/meta) wins over a pattern (/orders/{id})
    const candidates = routes
      .map((r) => ({ r, m: r.re.exec(path) }))
      .filter((x) => x.m)
      .sort((a, b) => a.r.names.length - b.r.names.length);
    for (const { r, m } of candidates as { r: Route; m: RegExpExecArray }[]) {
      pathMatched = true;
      if (r.method !== method && !(method === "HEAD" && r.method === "GET")) continue;
      const params: Record<string, string> = {};
      r.names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1])));
      const c = new Ctx(req, params, user);
      const out = method === "GET" || method === "HEAD" ? await r.handler(c) : await tx(() => r.handler(c));
      if (out instanceof Response) return out;
      if (out === undefined || out === null) return new Response(null, { status: 200 });
      return json(out);
    }
    if (pathMatched) return springError(405, "Method Not Allowed", path);
    return springError(404, "Not Found", path);
  } catch (e) {
    if (e instanceof HttpError) return errorBody(e.status, e.message);
    const db = fromDbError(e);
    if (db) return db;
    console.error("Unexpected error", method, path, e);
    return errorBody(500, UNEXPECTED);
  }
}
