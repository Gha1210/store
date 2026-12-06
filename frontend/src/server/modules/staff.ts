import { api } from "../router";
import { hashPassword, passwordMatches, throttle, type AuthUser } from "../auth";
import { insert, one, query, update, value, column } from "../db";
import { HttpError, bad, conflict, notFound } from "../http";
import { parse, S, type Schema } from "../validate";
import { audit, blankToNull, daysBetween, localTime, normalizePhone, todayAmman, AMMAN_OFFSET_MS } from "../util";
import { requestsBy } from "./orders";

/**
 * Employee accounts (EMPLOYEE role only), their weekly schedule and leave, plus other admin accounts.
 * Blocking or deleting takes effect at once: every request re-reads the user.
 */

const MAX_LEAVE_DAYS = 60;

const notFoundEmployee = () => notFound("الموظف غير موجود");

export async function checkPhone(raw: string, selfId: number | null): Promise<string> {
  const p = normalizePhone(raw);
  if (!/^07\d{8}$/.test(p)) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
  const taken = Number(await value("SELECT COUNT(*) FROM users WHERE phone = :p AND (:self IS NULL OR id <> :self)", { p, self: selfId }));
  if (taken > 0) throw conflict("رقم الهاتف مستخدم لحساب آخر");
  return p;
}

// ---------------------------------------------------------------- schedule and leave

const shiftRow = (r: any) => ({ weekday: r.weekday, startTime: localTime(r.start_time), endTime: localTime(r.end_time) });

async function schedule(employeeId: number) {
  return (await query<any>(
    `SELECT weekday, start_time, end_time FROM work_schedules WHERE employee_id = :id
     ORDER BY (weekday + 1) % 7`, { id: employeeId },
  )).map(shiftRow);
}

const LEAVE_SELECT = `
  SELECT l.*, u.full_name AS employee_name, d.full_name AS decided_by_name
  FROM leave_requests l
  JOIN users u ON u.id = l.employee_id
  LEFT JOIN users d ON d.id = l.decided_by`;

const leaveRow = (r: any) => ({
  id: r.id, employeeId: r.employee_id, employeeName: r.employee_name, fromDate: r.from_date, toDate: r.to_date,
  days: daysBetween(r.from_date, r.to_date) + 1, reason: r.reason, status: r.status,
  decidedByName: r.decided_by_name, decisionNote: r.decision_note, createdAt: r.created_at, decidedAt: r.decided_at ?? null,
});

async function leaveById(id: number) {
  const r = await one<any>(`${LEAVE_SELECT} WHERE l.id = :id`, { id });
  if (!r) throw notFound("طلب الإجازة غير موجود");
  return leaveRow(r);
}

async function currentLeave(employeeId: number) {
  const r = await one<any>(
    `${LEAVE_SELECT} WHERE l.employee_id = :e AND l.status = 'APPROVED' AND l.to_date >= :today
     ORDER BY l.from_date LIMIT 1`, { e: employeeId, today: todayAmman() },
  );
  return r ? leaveRow(r) : null;
}

async function checkLeave(employeeId: number, from: string, to: string, ignoreId: number | null) {
  if (to < from) throw bad("تاريخ نهاية الإجازة قبل بدايتها");
  if (daysBetween(from, to) + 1 > MAX_LEAVE_DAYS) throw bad("الإجازة أطول من " + MAX_LEAVE_DAYS + " يوماً");
  const overlap = Number(await value(
    `SELECT COUNT(*) FROM leave_requests
     WHERE employee_id = :e AND status IN ('PENDING', 'APPROVED') AND from_date <= :t AND to_date >= :f
       AND (:ignore IS NULL OR id <> :ignore)`, { e: employeeId, f: from, t: to, ignore: ignoreId },
  ));
  if (overlap > 0) throw conflict("توجد إجازة أخرى في نفس الأيام");
}

// ---------------------------------------------------------------- employees

async function employee(id: number) {
  const r = await one<any>(
    `SELECT u.id, u.full_name, u.phone, u.status, u.created_at, p.hired_at, p.notes, p.salary,
            (SELECT COUNT(*) FROM orders o WHERE o.created_by = u.id AND o.deleted_at IS NULL) AS orders_created
     FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id
     WHERE u.id = :id AND u.role = 'EMPLOYEE' AND u.deleted_at IS NULL`, { id },
  );
  if (!r) throw notFoundEmployee();
  return {
    id: r.id, fullName: r.full_name, phone: r.phone, status: r.status, hiredAt: r.hired_at ?? null, notes: r.notes ?? null,
    salary: r.salary ?? null, createdAt: r.created_at, schedule: await schedule(id), ordersCreated: Number(r.orders_created),
    currentLeave: await currentLeave(id),
  };
}

async function employees() {
  const ids = await column<number>(
    "SELECT id FROM users WHERE role = 'EMPLOYEE' AND deleted_at IS NULL ORDER BY (status = 'ACTIVE') DESC, full_name",
  );
  const out = [];
  for (const id of ids) out.push(await employee(id));
  return out;
}

const salary = () => S.dec({ decMin: 0, digits: [8, 2] });
const EMPLOYEE_CREATE: Schema = {
  fullName: S.str({ notBlank: true, size: [0, 120] }),
  phone: S.str({ notBlank: true, size: [0, 20] }),
  password: S.str({ notBlank: true, size: [8, 72] }),
  hiredAt: S.date(),
  salary: salary(),
  notes: S.str({ size: [0, 1000] }),
};
const EMPLOYEE_UPDATE: Schema = {
  fullName: S.str({ notBlank: true, size: [0, 120] }),
  phone: S.str({ notBlank: true, size: [0, 20] }),
  hiredAt: S.date(),
  salary: salary(),
  notes: S.str({ size: [0, 1000] }),
};
const LEAVE_CREATE: Schema = {
  fromDate: S.date({ notNull: true }),
  toDate: S.date({ notNull: true }),
  reason: S.str({ size: [0, 500] }),
};

api.get("/api/admin/employees", () => employees());
api.get("/api/admin/employees/{id}", async (c) => employee(c.id()));

api.post("/api/admin/employees", async (c) => {
  const r = parse<any>(await c.body(), EMPLOYEE_CREATE);
  const phone = await checkPhone(r.phone, null);
  const name = r.fullName.trim();
  const id = await insert(
    "INSERT INTO users (role, full_name, phone, password_hash) VALUES ('EMPLOYEE', :name, :phone, :hash)",
    { name, phone, hash: await hashPassword(r.password) },
  );
  await update("INSERT INTO employee_profiles (user_id, hired_at, notes, salary) VALUES (:id, :hired, :notes, :salary)", {
    id, hired: r.hiredAt ?? null, notes: blankToNull(r.notes), salary: r.salary ?? null,
  });
  await audit(c.me.id, "EMPLOYEE_CREATED", "user", id, { name, phone });
  return employee(id);
});

api.put("/api/admin/employees/{id}", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), EMPLOYEE_UPDATE);
  await employee(id);
  const phone = await checkPhone(r.phone, id);
  const name = r.fullName.trim();
  await update("UPDATE users SET full_name = :name, phone = :phone WHERE id = :id", { name, phone, id });
  await update(
    `INSERT INTO employee_profiles (user_id, hired_at, notes, salary) VALUES (:id, :hired, :notes, :salary)
     ON DUPLICATE KEY UPDATE hired_at = VALUES(hired_at), notes = VALUES(notes), salary = VALUES(salary)`,
    { id, hired: r.hiredAt ?? null, notes: blankToNull(r.notes), salary: r.salary ?? null },
  );
  const details: Record<string, unknown> = { name, phone };
  if (r.salary != null) details.salary = r.salary;
  await audit(c.me.id, "EMPLOYEE_UPDATED", "user", id, details);
  return employee(id);
});

api.post("/api/admin/employees/{id}/status", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), { status: S.str({ notBlank: true }) });
  await employee(id);
  if (r.status !== "ACTIVE" && r.status !== "BLOCKED") throw bad("الحالة يجب أن تكون نشط أو موقوف");
  await update("UPDATE users SET status = :s WHERE id = :id", { s: r.status, id });
  await audit(c.me.id, r.status === "BLOCKED" ? "EMPLOYEE_BLOCKED" : "EMPLOYEE_UNBLOCKED", "user", id, null);
  return employee(id);
});

api.post("/api/admin/employees/{id}/password", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), { password: S.str({ notBlank: true, size: [8, 72] }) });
  const e = await employee(id);
  await update("UPDATE users SET password_hash = :h WHERE id = :id", { h: await hashPassword(r.password), id });
  throttle.reset(e.phone);   // a locked-out employee can log in with the new password at once
  await audit(c.me.id, "EMPLOYEE_PASSWORD_RESET", "user", id, null);
  return { ok: true };
});

/** Soft delete. The phone gets a suffix so the same number can be given to a new account later. */
api.post("/api/admin/employees/{id}/delete", async (c) => {
  const id = c.id();
  const e = await employee(id);
  await update(
    "UPDATE users SET deleted_at = now(), status = 'DISABLED', phone = CONCAT(LEFT(phone, 10), '~', id) WHERE id = :id", { id },
  );
  await update(
    `UPDATE leave_requests SET status = 'REJECTED', decided_by = :a, decided_at = now(),
            decision_note = 'حُذف حساب الموظف' WHERE employee_id = :id AND status = 'PENDING'`, { a: c.me.id, id },
  );
  await audit(c.me.id, "EMPLOYEE_DELETED", "user", id, { name: e.fullName, phone: e.phone });
  return { deleted: true };
});

/** Replaces the whole week. Days not listed are days off. */
api.put("/api/admin/employees/{id}/schedule", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), {
    shifts: S.list({
      weekday: S.int({ notNull: true, min: 0, max: 6 }),
      startTime: S.time({ notNull: true }),
      endTime: S.time({ notNull: true }),
    }, { notNull: true, size: [0, 7] }),
  });
  await employee(id);
  const seen = new Set<number>();
  for (const s of r.shifts) {
    if (seen.has(s.weekday)) throw bad("كل يوم يظهر مرة واحدة فقط في الدوام");
    seen.add(s.weekday);
    if (!(s.endTime > s.startTime)) throw bad("وقت نهاية الدوام يجب أن يكون بعد وقت البداية");
  }
  await update("DELETE FROM work_schedules WHERE employee_id = :id", { id });
  for (const s of r.shifts) {
    await update("INSERT INTO work_schedules (employee_id, weekday, start_time, end_time) VALUES (:id, :d, :s, :e)", {
      id, d: s.weekday, s: s.startTime, e: s.endTime,
    });
  }
  await audit(c.me.id, "EMPLOYEE_SCHEDULE", "user", id, { days: r.shifts.length });
  return employee(id);
});

/** Admin records leave directly (approved straight away), e.g. sick days phoned in. */
api.post("/api/admin/employees/{id}/leave", async (c) => {
  const employeeId = c.id();
  const r = parse<any>(await c.body(), LEAVE_CREATE);
  await employee(employeeId);
  await checkLeave(employeeId, r.fromDate, r.toDate, null);
  const id = await insert(
    `INSERT INTO leave_requests (employee_id, from_date, to_date, reason, status, decided_by, decided_at, decision_note)
     VALUES (:e, :f, :t, :r, 'APPROVED', :a, now(), 'سجّلها المدير')`,
    { e: employeeId, f: r.fromDate, t: r.toDate, r: blankToNull(r.reason), a: c.me.id },
  );
  await audit(c.me.id, "LEAVE_ADDED", "leave_request", id, { employeeId, from: r.fromDate, to: r.toDate });
  return leaveById(id);
});

api.get("/api/admin/leave", async (c) => {
  const st = blankToNull(c.q("status"));
  const employeeId = c.qInt("employeeId");
  if (st != null && !["PENDING", "APPROVED", "REJECTED"].includes(st)) throw bad("حالة غير معروفة");
  return (await query<any>(
    `${LEAVE_SELECT}
     WHERE u.deleted_at IS NULL
       AND (:status IS NULL OR l.status = :status)
       AND (:emp IS NULL OR l.employee_id = :emp)
     ORDER BY (l.status = 'PENDING') DESC, l.from_date DESC, l.id DESC
     LIMIT 200`, { status: st, emp: employeeId },
  )).map(leaveRow);
});

api.post("/api/admin/leave/{id}/decision", async (c) => {
  const leaveId = c.id();
  const r = parse<any>(await c.body(), { approve: S.bool({ notNull: true }), note: S.str({ size: [0, 500] }) });
  const l = await one<any>("SELECT employee_id, from_date, to_date, status FROM leave_requests WHERE id = :id FOR UPDATE", { id: leaveId });
  if (!l) throw notFound("طلب الإجازة غير موجود");
  if (l.status !== "PENDING") throw conflict("تم البت في طلب الإجازة مسبقاً");
  if (r.approve) await checkLeave(l.employee_id, l.from_date, l.to_date, leaveId);
  await update(
    "UPDATE leave_requests SET status = :s, decided_by = :a, decided_at = now(), decision_note = :n WHERE id = :id",
    { s: r.approve ? "APPROVED" : "REJECTED", a: c.me.id, n: blankToNull(r.note), id: leaveId },
  );
  await audit(c.me.id, r.approve ? "LEAVE_APPROVED" : "LEAVE_REJECTED", "leave_request", leaveId, null);
  return leaveById(leaveId);
});

/** Admin can cancel any leave (e.g. entered by mistake). */
api.post("/api/admin/leave/{id}/delete", async (c) => {
  const id = c.id();
  const n = await update("DELETE FROM leave_requests WHERE id = :id", { id });
  if (!n) throw notFound("طلب الإجازة غير موجود");
  await audit(c.me.id, "LEAVE_DELETED", "leave_request", id, null);
  return { deleted: true };
});

// ---------------------------------------------------------------- the employee's own area (/api/staff)

/** Employees only: an admin has no schedule and decides leave instead of asking for it. */
function employeeOnly(me: AuthUser): number {
  if (me.role !== "EMPLOYEE") throw new HttpError(403, "هذه الصفحة لحسابات الموظفين");
  return me.id;
}

async function home(employeeId: number) {
  const name = await value<string>("SELECT full_name FROM users WHERE id = :id", { id: employeeId });
  const today = todayAmman();
  const weekday = new Date(Date.now() + AMMAN_OFFSET_MS).getUTCDay();   // 0 = Sunday ... 6 = Saturday
  const week = await schedule(employeeId);
  const todayShift = week.find((s) => s.weekday === weekday) ?? null;
  const notes = (await query<any>(
    `SELECT a.id, a.body, a.created_at, u.full_name FROM announcements a JOIN users u ON u.id = a.author_id
     WHERE a.audience IN ('ALL', 'STAFF') AND (a.expires_at IS NULL OR a.expires_at > now())
     ORDER BY a.created_at DESC LIMIT 20`,
  )).map((r) => ({ id: r.id, body: r.body, authorName: r.full_name, createdAt: r.created_at }));
  const w = (await one<any>(
    `SELECT COUNT(CASE WHEN status = 'PENDING_PAYMENT' THEN 1 END) AS pending_payment,
            COUNT(CASE WHEN status = 'PREPARING' THEN 1 END) AS preparing,
            COUNT(CASE WHEN status = 'SHIPPED' THEN 1 END) AS shipped,
            COUNT(CASE WHEN created_by = :e
                AND created_at >= CONVERT_TZ(CAST(:today AS DATETIME), '+03:00', '+00:00') THEN 1 END) AS mine_today
     FROM orders WHERE deleted_at IS NULL`, { e: employeeId, today },
  ))!;
  return {
    fullName: name, todayWeekday: weekday, todayShift, schedule: week, currentLeave: await currentLeave(employeeId), notes,
    workload: {
      pendingPayment: Number(w.pending_payment), preparing: Number(w.preparing), shipped: Number(w.shipped),
      myOrdersToday: Number(w.mine_today),
    },
  };
}

api.get("/api/staff/home", async (c) => home(employeeOnly(c.me)));

api.get("/api/staff/leave", async (c) => {
  const e = employeeOnly(c.me);
  return (await query<any>(
    `${LEAVE_SELECT} WHERE l.employee_id = :e ORDER BY (l.status = 'PENDING') DESC, l.from_date DESC, l.id DESC LIMIT 50`, { e },
  )).map(leaveRow);
});

api.post("/api/staff/leave", async (c) => {
  const r = parse<any>(await c.body(), LEAVE_CREATE);
  const e = employeeOnly(c.me);
  await checkLeave(e, r.fromDate, r.toDate, null);
  if (r.fromDate < todayAmman()) throw bad("لا يمكن طلب إجازة بتاريخ مضى");
  const id = await insert(
    "INSERT INTO leave_requests (employee_id, from_date, to_date, reason) VALUES (:e, :f, :t, :r)",
    { e, f: r.fromDate, t: r.toDate, r: blankToNull(r.reason) },
  );
  return leaveById(id);
});

/** An employee withdraws their own request while it still waits; decided leave is the admin's to change. */
api.post("/api/staff/leave/{id}/cancel", async (c) => {
  const leaveId = c.id();
  const e = employeeOnly(c.me);
  const row = await one<any>("SELECT employee_id, status FROM leave_requests WHERE id = :id FOR UPDATE", { id: leaveId });
  if (!row || row.employee_id !== e) throw notFound("طلب الإجازة غير موجود");
  if (row.status !== "PENDING") throw conflict("تم البت في طلب الإجازة، تواصل مع المدير لتغييره");
  await update("DELETE FROM leave_requests WHERE id = :id", { id: leaveId });
  await audit(e, "LEAVE_WITHDRAWN", "leave_request", leaveId, null);
  return { deleted: true };
});

/** Delete requests this employee filed, with the admin's decision and note. */
api.get("/api/staff/requests", async (c) => requestsBy(employeeOnly(c.me)));

// ---------------------------------------------------------------- other admin accounts

/**
 * Every change asks for the acting admin's own password again, so a session left open on a shared phone
 * cannot quietly add an admin. An admin cannot remove themself, so one always stays.
 */
async function admins(me: AuthUser) {
  return (await query<any>(
    "SELECT id, full_name, phone, status, created_at FROM users WHERE role = 'ADMIN' AND deleted_at IS NULL ORDER BY created_at, id",
  )).map((r) => ({ id: r.id, fullName: r.full_name, phone: r.phone, status: r.status, createdAt: r.created_at, me: r.id === me.id }));
}

async function confirm(me: AuthUser, myPassword: string | null) {
  const u = await one<any>("SELECT password_hash FROM users WHERE id = :id", { id: me.id });
  if (myPassword == null || !(await passwordMatches(myPassword, u?.password_hash))) throw bad("كلمة السر الخاصة بك غير صحيحة");
}

async function otherAdmin(id: number, me: AuthUser, selfMessage: string) {
  if (id === me.id) throw bad(selfMessage);
  const a = (await admins(me)).find((x) => x.id === id);
  if (!a) throw notFound("حساب المدير غير موجود");
  return a;
}

const myPassword = () => S.str({ notBlank: true });

api.get("/api/admin/admins", async (c) => admins(c.me));

api.post("/api/admin/admins", async (c) => {
  const r = parse<any>(await c.body(), {
    fullName: S.str({ notBlank: true, size: [0, 120] }),
    phone: S.str({ notBlank: true, size: [0, 20] }),
    password: S.str({ notBlank: true, size: [10, 72] }),
    myPassword: myPassword(),
  });
  await confirm(c.me, r.myPassword);
  const p = await checkPhone(r.phone, null);
  const name = r.fullName.trim();
  const id = await insert(
    "INSERT INTO users (role, full_name, phone, password_hash, phone_verified) VALUES ('ADMIN', :name, :phone, :hash, TRUE)",
    { name, phone: p, hash: await hashPassword(r.password) },
  );
  await audit(c.me.id, "ADMIN_CREATED", "user", id, { name, phone: p });
  return admins(c.me);
});

api.post("/api/admin/admins/{id}/password", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), {
    password: S.str({ notBlank: true, size: [10, 72] }),
    myPassword: myPassword(),
  });
  await confirm(c.me, r.myPassword);
  const a = await otherAdmin(id, c.me, "لتغيير كلمة السر الخاصة بك استخدم البطاقة «كلمة السر الخاصة بك».");
  await update("UPDATE users SET password_hash = :h WHERE id = :id", { h: await hashPassword(r.password), id });
  throttle.reset(a.phone);
  await audit(c.me.id, "ADMIN_PASSWORD_RESET", "user", id, null);
  return { ok: true };
});

/** Soft delete, like an employee: the phone gets a suffix so it can be used again. */
api.post("/api/admin/admins/{id}/delete", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), { myPassword: myPassword() });
  await confirm(c.me, r.myPassword);
  const a = await otherAdmin(id, c.me, "لا يمكنك حذف حسابك أنت.");
  await update(
    "UPDATE users SET deleted_at = now(), status = 'DISABLED', phone = CONCAT(LEFT(phone, 10), '~', id) WHERE id = :id", { id },
  );
  await audit(c.me.id, "ADMIN_DELETED", "user", id, { name: a.fullName, phone: a.phone });
  return admins(c.me);
});
