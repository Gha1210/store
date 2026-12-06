import { hashPassword, throttle } from "./auth";
import { config } from "./config";
import { one, update, value } from "./db";
import { audit, normalizePhone } from "./util";

/**
 * Creates the first admin from ADMIN_PHONE / ADMIN_PASSWORD, only when no admin exists yet.
 *
 * Emergency way back in, for when every admin has forgotten their password: start once with ADMIN_RESET=true.
 * The admin whose phone is ADMIN_PHONE then gets ADMIN_PASSWORD as their password and is un-blocked.
 * Remove ADMIN_RESET straight after, or every restart sets the password back again.
 */
export type AdminSeed = { phone: string; password: string; name: string; reset: boolean };

export async function seedAdmin(over?: AdminSeed): Promise<void> {
  const { phone, password, name, reset } = over ?? config().admin;
  const admins = Number(await value("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'"));
  if (admins > 0) {
    if (reset) await resetPassword(phone, password);
    return;
  }
  if (!phone.trim() || !password.trim()) {
    console.warn("No admin exists and ADMIN_PHONE / ADMIN_PASSWORD are not set: nobody can log in yet.");
    return;
  }
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
  const p = normalizePhone(phone);
  await update(
    `INSERT INTO users (role, full_name, phone, password_hash, phone_verified)
     VALUES ('ADMIN', :name, :phone, :hash, TRUE)`,
    { name, phone: p, hash: await hashPassword(password) },
  );
  console.log(`First admin created for phone ${p}`);
}

async function resetPassword(phone: string, password: string) {
  if (!phone.trim() || password.length < 10) {
    console.error("ADMIN_RESET is on but ADMIN_PHONE / ADMIN_PASSWORD (10+ characters) are not set: nothing was reset.");
    return;
  }
  const p = normalizePhone(phone);
  const admin = await one<{ id: number }>(
    "SELECT id FROM users WHERE phone = :p AND deleted_at IS NULL AND role = 'ADMIN'",
    { p },
  );
  if (!admin) {
    console.error(`ADMIN_RESET is on but no admin has phone ${p}: nothing was reset.`);
    return;
  }
  await update("UPDATE users SET password_hash = :h, status = 'ACTIVE' WHERE id = :id", {
    h: await hashPassword(password),
    id: admin.id,
  });
  throttle.reset(p);
  await audit(admin.id, "ADMIN_PASSWORD_RESET_ENV", "user", admin.id, { phone: p });
  console.warn(`ADMIN_RESET: password reset for admin ${p}. Remove ADMIN_RESET now, or every restart resets it again.`);
}
