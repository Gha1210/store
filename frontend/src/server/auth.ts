import { createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { config } from "./config";
import { one } from "./db";

export type Role = "ADMIN" | "EMPLOYEE" | "CUSTOMER";
export type AuthUser = { id: number; role: Role };

// ------------------------------------------------------------------ passwords (bcrypt, same hashes as Spring)

export async function hashPassword(p: string): Promise<string> {
  return bcrypt.hash(p, 10);
}

export async function passwordMatches(p: string | null | undefined, hash: string | null | undefined): Promise<boolean> {
  if (p == null || !hash) return false;
  try {
    return await bcrypt.compare(p, hash);
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ JWT (HS256, subject = user id, role claim)

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

function secret(): Buffer {
  const s = config().jwtSecret;
  if (!s || Buffer.byteLength(s, "utf8") < 32) {
    throw new Error(
      "JWT_SECRET is missing or too short (need at least 32 characters). Generate one with: openssl rand -base64 48",
    );
  }
  return Buffer.from(s, "utf8");
}

export function signToken(id: number, role: Role): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "HS256" }));
  const body = b64url(JSON.stringify({ sub: String(id), role, iat: now, exp: now + config().jwtMinutes * 60 }));
  const sig = createHmac("sha256", secret()).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

/** null when the token is invalid or expired. */
export function parseToken(token: string): AuthUser | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const head = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (head.alg !== "HS256") return null;
    const want = createHmac("sha256", secret()).update(`${parts[0]}.${parts[1]}`).digest();
    const got = Buffer.from(parts[2], "base64url");
    if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
    const c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (typeof c.exp === "number" && c.exp * 1000 <= Date.now()) return null;
    const id = Number(c.sub);
    if (!Number.isSafeInteger(id)) return null;
    return { id, role: c.role };
  } catch {
    return null;
  }
}

/**
 * Reads "Authorization: Bearer <token>". The user is re-checked in the database on every request, so a
 * blocked or deleted employee loses access immediately. The role comes from the database, not the token.
 */
export async function currentUser(req: Request): Promise<AuthUser | null> {
  const h = req.headers.get("authorization");
  if (!h || !h.startsWith("Bearer ")) return null;
  const t = parseToken(h.substring(7));
  if (!t) return null;
  const u = await one<{ id: number; role: Role }>(
    "SELECT id, role FROM users WHERE id = :id AND status = 'ACTIVE' AND deleted_at IS NULL",
    { id: t.id },
  );
  return u ? { id: u.id, role: u.role } : null;
}

// ------------------------------------------------------------------ login throttle

/**
 * After MAX_FAILURES wrong passwords for one phone number within WINDOW, that phone may not try again until
 * the window has passed. Counted per phone. Kept in memory: a restart clears it.
 */
export const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;
const CLEANUP_ABOVE = 10_000;

type Entry = { failures: number; first: number };
const gt = globalThis as unknown as { __storeThrottle?: Map<string, Entry> };
const entries: Map<string, Entry> = (gt.__storeThrottle ??= new Map());

export const throttle = {
  /** Minutes until this phone may try again, or 0 when it may try now. */
  lockedMinutes(phone: string): number {
    const e = entries.get(phone);
    if (!e || e.failures < MAX_FAILURES) return 0;
    const left = e.first + WINDOW_MS - Date.now();
    if (left <= 0) {
      entries.delete(phone);
      return 0;
    }
    return Math.max(1, Math.floor((Math.floor(left / 1000) + 59) / 60));
  },
  failed(phone: string) {
    const now = Date.now();
    const e = entries.get(phone);
    entries.set(phone, !e || e.first + WINDOW_MS < now ? { failures: 1, first: now } : { failures: e.failures + 1, first: e.first });
    if (entries.size > CLEANUP_ABOVE) {
      for (const [k, x] of entries) if (x.first + WINDOW_MS < now) entries.delete(k);
    }
  },
  reset(phone: string) {
    entries.delete(phone);
  },
  clear() {
    entries.clear();
  },
};
