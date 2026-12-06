import { api } from "../router";
import { hashPassword, passwordMatches, signToken, throttle, type Role } from "../auth";
import { one, update, value } from "../db";
import { HttpError, bad } from "../http";
import { parse, S } from "../validate";
import { normalizePhone } from "../util";

// One generic message for every failure, so attackers can't tell which phone numbers exist.
const BAD_LOGIN = "رقم الهاتف أو كلمة السر غير صحيحة";
export const BLOCKED = "حسابك موقوف حالياً. تواصل مع المدير.";

/** Checked against when the phone is unknown, so both cases take the same bcrypt time. */
let dummyHash: Promise<string> | null = null;

export function minutes(n: number): string {
  return n === 1 ? "دقيقة" : n === 2 ? "دقيقتين" : n <= 10 ? n + " دقائق" : n + " دقيقة";
}

export async function login(phone: string, password: string) {
  const normalized = normalizePhone(phone);
  const wait = throttle.lockedMinutes(normalized);
  if (wait > 0) {
    throw new HttpError(429, "محاولات دخول خاطئة كثيرة لهذا الرقم. حاول بعد " + minutes(wait) + ".");
  }
  const user = await one<{ id: number; role: Role; full_name: string; password_hash: string; status: string }>(
    "SELECT id, role, full_name, password_hash, status FROM users WHERE phone = :p AND deleted_at IS NULL",
    { p: normalized },
  );
  if (!user) {
    dummyHash ??= hashPassword("timing-equaliser-not-a-real-password");
    await passwordMatches(password, await dummyHash);
    throttle.failed(normalized);
    throw new HttpError(401, BAD_LOGIN);
  }
  if (!(await passwordMatches(password, user.password_hash))) {
    throttle.failed(normalized);
    throw new HttpError(401, BAD_LOGIN);
  }
  throttle.reset(normalized);
  // Only someone who knows the password learns the account is blocked.
  if (user.status !== "ACTIVE") throw new HttpError(403, BLOCKED);
  return { token: signToken(user.id, user.role), role: user.role, fullName: user.full_name };
}

api.get("/api/health", async () => {
  const db = Number(await value("SELECT 1"));
  const tables = Number(
    await value("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()"),
  );
  return { status: "UP", db: db === 1 ? "UP" : "DOWN", tables };
});

api.post("/api/auth/login", async (c) => {
  const r = parse<{ phone: string; password: string }>(await c.body(), {
    phone: S.str({ notBlank: true }),
    password: S.str({ notBlank: true }),
  });
  return login(r.phone, r.password);
});

api.get("/api/auth/me", async (c) => {
  const u = await one<any>("SELECT id, full_name, phone, role FROM users WHERE id = :id", { id: c.me.id });
  if (!u) throw new HttpError(401, "Unauthorized");
  return { id: u.id, fullName: u.full_name, phone: u.phone, role: u.role };
});

/** Any logged-in user changes their own password; the current one is checked first. */
api.post("/api/auth/password", async (c) => {
  const r = parse<{ currentPassword: string; newPassword: string }>(await c.body(), {
    currentPassword: S.str({ notBlank: true }),
    newPassword: S.str({ notBlank: true, size: [8, 72] }),
  });
  const u = await one<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = :id", { id: c.me.id });
  if (!u) throw new HttpError(401, BAD_LOGIN);
  if (!(await passwordMatches(r.currentPassword, u.password_hash))) throw bad("كلمة السر الحالية غير صحيحة");
  if (r.currentPassword === r.newPassword) throw bad("كلمة السر الجديدة مثل الحالية");
  await update("UPDATE users SET password_hash = :h WHERE id = :id", { h: await hashPassword(r.newPassword), id: c.me.id });
  return { ok: true };
});
