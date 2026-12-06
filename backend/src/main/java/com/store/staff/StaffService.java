package com.store.staff;

import com.store.common.AuditLog;
import com.store.security.AuthUser;
import com.store.staff.StaffDtos.*;
import com.store.user.Phones;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Employee accounts (EMPLOYEE role only; admins are in AdminAccountService), their weekly schedule and leave.
 * Blocking or deleting takes effect at once: the JWT filter re-reads the user on every request.
 */
@Service
public class StaffService {

    static final ZoneId STORE_ZONE = ZoneId.of("Asia/Amman");
    private static final int MAX_LEAVE_DAYS = 60;

    private final NamedParameterJdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final AuditLog audit;
    private final com.store.auth.LoginThrottle throttle;

    public StaffService(NamedParameterJdbcTemplate jdbc, PasswordEncoder encoder, AuditLog audit,
                        com.store.auth.LoginThrottle throttle) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.audit = audit;
        this.throttle = throttle;
    }

    // =====================================================================
    // employees
    // =====================================================================

    public List<Employee> list() {
        List<Long> ids = jdbc.queryForList("""
            SELECT id FROM users WHERE role = 'EMPLOYEE' AND deleted_at IS NULL
            ORDER BY (status = 'ACTIVE') DESC, full_name
            """, new MapSqlParameterSource(), Long.class);
        List<Employee> out = new ArrayList<>();
        for (Long id : ids) out.add(get(id));
        return out;
    }

    public Employee get(Long id) {
        return jdbc.query("""
            SELECT u.id, u.full_name, u.phone, u.status, u.created_at, p.hired_at, p.notes, p.salary,
                   (SELECT COUNT(*) FROM orders o WHERE o.created_by = u.id AND o.deleted_at IS NULL) AS orders_created
            FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id
            WHERE u.id = :id AND u.role = 'EMPLOYEE' AND u.deleted_at IS NULL
            """, new MapSqlParameterSource("id", id), rs -> {
                if (!rs.next()) throw notFound();
                return new Employee(rs.getLong("id"), rs.getString("full_name"), rs.getString("phone"),
                    rs.getString("status"), rs.getObject("hired_at", LocalDate.class), rs.getString("notes"),
                    rs.getBigDecimal("salary"), rs.getTimestamp("created_at").toInstant(), schedule(id), rs.getLong("orders_created"),
                    currentLeave(id));
            });
    }

    @Transactional
    public Employee create(EmployeeCreate r, AuthUser admin) {
        String phone = checkPhone(r.phone(), null);
        Long id = jdbc.queryForObject("""
            INSERT INTO users (role, full_name, phone, password_hash) VALUES ('EMPLOYEE', :name, :phone, :hash)
            RETURNING id
            """, new MapSqlParameterSource().addValue("name", r.fullName().trim()).addValue("phone", phone)
            .addValue("hash", encoder.encode(r.password())), Long.class);
        jdbc.update("INSERT INTO employee_profiles (user_id, hired_at, notes, salary) VALUES (:id, :hired, :notes, :salary)",
            new MapSqlParameterSource().addValue("id", id).addValue("hired", r.hiredAt())
                .addValue("notes", blankToNull(r.notes())).addValue("salary", r.salary()));
        audit.record(admin.id(), "EMPLOYEE_CREATED", "user", id, Map.of("name", r.fullName().trim(), "phone", phone));
        return get(id);
    }

    @Transactional
    public Employee update(Long id, EmployeeUpdate r, AuthUser admin) {
        get(id);
        String phone = checkPhone(r.phone(), id);
        jdbc.update("UPDATE users SET full_name = :name, phone = :phone WHERE id = :id",
            new MapSqlParameterSource().addValue("name", r.fullName().trim()).addValue("phone", phone).addValue("id", id));
        jdbc.update("""
            INSERT INTO employee_profiles (user_id, hired_at, notes, salary) VALUES (:id, :hired, :notes, :salary)
            ON CONFLICT (user_id) DO UPDATE SET hired_at = EXCLUDED.hired_at, notes = EXCLUDED.notes, salary = EXCLUDED.salary
            """, new MapSqlParameterSource().addValue("id", id).addValue("hired", r.hiredAt())
            .addValue("notes", blankToNull(r.notes())).addValue("salary", r.salary()));
        var details = new HashMap<String, Object>(Map.of("name", r.fullName().trim(), "phone", phone));
        if (r.salary() != null) details.put("salary", r.salary());
        audit.record(admin.id(), "EMPLOYEE_UPDATED", "user", id, details);
        return get(id);
    }

    @Transactional
    public Employee setStatus(Long id, String status, AuthUser admin) {
        get(id);
        if (!status.equals("ACTIVE") && !status.equals("BLOCKED")) throw bad("الحالة يجب أن تكون نشط أو موقوف");
        jdbc.update("UPDATE users SET status = :s WHERE id = :id",
            new MapSqlParameterSource().addValue("s", status).addValue("id", id));
        audit.record(admin.id(), status.equals("BLOCKED") ? "EMPLOYEE_BLOCKED" : "EMPLOYEE_UNBLOCKED", "user", id, null);
        return get(id);
    }

    @Transactional
    public void resetPassword(Long id, String password, AuthUser admin) {
        Employee e = get(id);
        jdbc.update("UPDATE users SET password_hash = :h WHERE id = :id",
            new MapSqlParameterSource().addValue("h", encoder.encode(password)).addValue("id", id));
        throttle.reset(e.phone());   // a locked-out employee can log in with the new password at once
        audit.record(admin.id(), "EMPLOYEE_PASSWORD_RESET", "user", id, null);
    }

    /**
     * Soft delete. The phone gets a suffix so the same number can be given to a new account later;
     * orders keep pointing at the old user, so history still shows who entered them.
     */
    @Transactional
    public void delete(Long id, AuthUser admin) {
        Employee e = get(id);
        jdbc.update("""
            UPDATE users SET deleted_at = now(), status = 'DISABLED', phone = LEFT(phone, 10) || '~' || id
            WHERE id = :id
            """, new MapSqlParameterSource("id", id));
        jdbc.update("UPDATE leave_requests SET status = 'REJECTED', decided_by = :a, decided_at = now(), "
            + "decision_note = 'حُذف حساب الموظف' WHERE employee_id = :id AND status = 'PENDING'",
            new MapSqlParameterSource().addValue("a", admin.id()).addValue("id", id));
        audit.record(admin.id(), "EMPLOYEE_DELETED", "user", id, Map.of("name", e.fullName(), "phone", e.phone()));
    }

    // =====================================================================
    // schedule
    // =====================================================================

    public List<Shift> schedule(Long employeeId) {
        return jdbc.query("""
            SELECT weekday, start_time, end_time FROM work_schedules WHERE employee_id = :id
            ORDER BY (weekday + 1) % 7      -- Saturday first, like the store's week
            """, new MapSqlParameterSource("id", employeeId),
            (rs, i) -> new Shift((int) rs.getShort("weekday"), rs.getObject("start_time", java.time.LocalTime.class),
                rs.getObject("end_time", java.time.LocalTime.class)));
    }

    /** Replaces the whole week. Days not listed are days off. */
    @Transactional
    public Employee setSchedule(Long id, List<Shift> shifts, AuthUser admin) {
        get(id);
        Set<Integer> seen = new HashSet<>();
        for (Shift s : shifts) {
            if (!seen.add(s.weekday())) throw bad("كل يوم يظهر مرة واحدة فقط في الدوام");
            if (!s.endTime().isAfter(s.startTime())) throw bad("وقت نهاية الدوام يجب أن يكون بعد وقت البداية");
        }
        jdbc.update("DELETE FROM work_schedules WHERE employee_id = :id", new MapSqlParameterSource("id", id));
        for (Shift s : shifts) {
            jdbc.update("""
                INSERT INTO work_schedules (employee_id, weekday, start_time, end_time) VALUES (:id, :d, :s, :e)
                """, new MapSqlParameterSource().addValue("id", id).addValue("d", s.weekday())
                .addValue("s", s.startTime()).addValue("e", s.endTime()));
        }
        audit.record(admin.id(), "EMPLOYEE_SCHEDULE", "user", id, Map.of("days", shifts.size()));
        return get(id);
    }

    // =====================================================================
    // leave
    // =====================================================================

    private static final String LEAVE_SELECT = """
        SELECT l.*, u.full_name AS employee_name, d.full_name AS decided_by_name
        FROM leave_requests l
        JOIN users u ON u.id = l.employee_id
        LEFT JOIN users d ON d.id = l.decided_by
        """;

    public List<LeaveDto> leave(String status, Long employeeId) {
        String st = blankToNull(status);
        if (st != null && !Set.of("PENDING", "APPROVED", "REJECTED").contains(st)) throw bad("حالة غير معروفة");
        return jdbc.query(LEAVE_SELECT + """
            WHERE u.deleted_at IS NULL
              AND (CAST(:status AS TEXT) IS NULL OR l.status = CAST(:status AS TEXT))
              AND (CAST(:emp AS BIGINT) IS NULL OR l.employee_id = CAST(:emp AS BIGINT))
            ORDER BY (l.status = 'PENDING') DESC, l.from_date DESC, l.id DESC
            LIMIT 200
            """, new MapSqlParameterSource().addValue("status", st, java.sql.Types.VARCHAR)
            .addValue("emp", employeeId, java.sql.Types.BIGINT), this::leaveRow);
    }

    @Transactional
    public LeaveDto addLeave(Long employeeId, LeaveCreate r, AuthUser admin) {
        get(employeeId);
        checkLeave(employeeId, r.fromDate(), r.toDate(), null);
        Long id = jdbc.queryForObject("""
            INSERT INTO leave_requests (employee_id, from_date, to_date, reason, status, decided_by, decided_at, decision_note)
            VALUES (:e, :f, :t, :r, 'APPROVED', :a, now(), 'سجّلها المدير')
            RETURNING id
            """, new MapSqlParameterSource().addValue("e", employeeId).addValue("f", r.fromDate())
            .addValue("t", r.toDate()).addValue("r", blankToNull(r.reason())).addValue("a", admin.id()), Long.class);
        audit.record(admin.id(), "LEAVE_ADDED", "leave_request", id,
            Map.of("employeeId", employeeId, "from", r.fromDate().toString(), "to", r.toDate().toString()));
        return leaveById(id);
    }

    /** The employee's own leave, newest first. */
    public List<LeaveDto> myLeave(Long employeeId) {
        return jdbc.query(LEAVE_SELECT + """
            WHERE l.employee_id = :e ORDER BY (l.status = 'PENDING') DESC, l.from_date DESC, l.id DESC LIMIT 50
            """, new MapSqlParameterSource("e", employeeId), this::leaveRow);
    }

    /** An employee withdraws their own request while it still waits; decided leave is the admin's to change. */
    @Transactional
    public void cancelLeave(Long employeeId, Long leaveId) {
        var row = jdbc.query("SELECT employee_id, status FROM leave_requests WHERE id = :id FOR UPDATE",
            new MapSqlParameterSource("id", leaveId), (rs, i) -> new Object[] {rs.getLong(1), rs.getString(2)});
        if (row.isEmpty() || !employeeId.equals(row.get(0)[0])) throw notFound("طلب الإجازة غير موجود");
        if (!"PENDING".equals(row.get(0)[1])) throw conflict("تم البت في طلب الإجازة، تواصل مع المدير لتغييره");
        jdbc.update("DELETE FROM leave_requests WHERE id = :id", new MapSqlParameterSource("id", leaveId));
        audit.record(employeeId, "LEAVE_WITHDRAWN", "leave_request", leaveId, null);
    }

    public StaffHome home(Long employeeId) {
        String name = jdbc.queryForObject("SELECT full_name FROM users WHERE id = :id",
            new MapSqlParameterSource("id", employeeId), String.class);
        LocalDate today = LocalDate.now(STORE_ZONE);
        int weekday = today.getDayOfWeek().getValue() % 7;     // java Monday=1..Sunday=7 -> Sunday=0
        List<Shift> week = schedule(employeeId);
        Shift todayShift = week.stream().filter(s -> s.weekday() == weekday).findFirst().orElse(null);
        List<StaffNote> notes = jdbc.query("""
            SELECT a.id, a.body, a.created_at, u.full_name FROM announcements a JOIN users u ON u.id = a.author_id
            WHERE a.audience IN ('ALL', 'STAFF') AND (a.expires_at IS NULL OR a.expires_at > now())
            ORDER BY a.created_at DESC LIMIT 20
            """, new MapSqlParameterSource(), (rs, i) -> new StaffNote(rs.getLong("id"), rs.getString("body"),
                rs.getString("full_name"), rs.getTimestamp("created_at").toInstant()));
        Workload work = jdbc.queryForObject("""
            SELECT COUNT(*) FILTER (WHERE status = 'PENDING_PAYMENT') AS pending_payment,
                   COUNT(*) FILTER (WHERE status = 'PREPARING') AS preparing,
                   COUNT(*) FILTER (WHERE status = 'SHIPPED') AS shipped,
                   COUNT(*) FILTER (WHERE created_by = :e
                       AND created_at >= (CAST(:today AS DATE)::timestamp AT TIME ZONE 'Asia/Amman')) AS mine_today
            FROM orders WHERE deleted_at IS NULL
            """, new MapSqlParameterSource().addValue("e", employeeId).addValue("today", today),
            (rs, i) -> new Workload(rs.getLong("pending_payment"), rs.getLong("preparing"), rs.getLong("shipped"),
                rs.getLong("mine_today")));
        return new StaffHome(name, weekday, todayShift, week, currentLeave(employeeId), notes, work);
    }

    /** For the employee screens in Step 7: a request waits for the admin. */
    @Transactional
    public LeaveDto requestLeave(Long employeeId, LeaveCreate r) {
        checkLeave(employeeId, r.fromDate(), r.toDate(), null);
        if (r.fromDate().isBefore(LocalDate.now(STORE_ZONE))) throw bad("لا يمكن طلب إجازة بتاريخ مضى");
        Long id = jdbc.queryForObject("""
            INSERT INTO leave_requests (employee_id, from_date, to_date, reason) VALUES (:e, :f, :t, :r) RETURNING id
            """, new MapSqlParameterSource().addValue("e", employeeId).addValue("f", r.fromDate())
            .addValue("t", r.toDate()).addValue("r", blankToNull(r.reason())), Long.class);
        return leaveById(id);
    }

    @Transactional
    public LeaveDto decide(Long leaveId, LeaveDecision r, AuthUser admin) {
        var row = jdbc.query("SELECT employee_id, from_date, to_date, status FROM leave_requests WHERE id = :id FOR UPDATE",
            new MapSqlParameterSource("id", leaveId), (rs, i) -> new Object[] {
                rs.getLong(1), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getString(4)});
        if (row.isEmpty()) throw notFound("طلب الإجازة غير موجود");
        Object[] l = row.get(0);
        if (!"PENDING".equals(l[3])) throw conflict("تم البت في طلب الإجازة مسبقاً");
        if (r.approve()) checkLeave((Long) l[0], (LocalDate) l[1], (LocalDate) l[2], leaveId);
        jdbc.update("""
            UPDATE leave_requests SET status = :s, decided_by = :a, decided_at = now(), decision_note = :n WHERE id = :id
            """, new MapSqlParameterSource().addValue("s", r.approve() ? "APPROVED" : "REJECTED")
            .addValue("a", admin.id()).addValue("n", blankToNull(r.note())).addValue("id", leaveId));
        audit.record(admin.id(), r.approve() ? "LEAVE_APPROVED" : "LEAVE_REJECTED", "leave_request", leaveId, null);
        return leaveById(leaveId);
    }

    /** Admin can cancel any leave (e.g. entered by mistake). */
    @Transactional
    public void deleteLeave(Long leaveId, AuthUser admin) {
        int n = jdbc.update("DELETE FROM leave_requests WHERE id = :id", new MapSqlParameterSource("id", leaveId));
        if (n == 0) throw notFound("طلب الإجازة غير موجود");
        audit.record(admin.id(), "LEAVE_DELETED", "leave_request", leaveId, null);
    }

    private void checkLeave(Long employeeId, LocalDate from, LocalDate to, Long ignoreId) {
        if (to.isBefore(from)) throw bad("تاريخ نهاية الإجازة قبل بدايتها");
        if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_LEAVE_DAYS) throw bad("الإجازة أطول من " + MAX_LEAVE_DAYS + " يوماً");
        Integer overlap = jdbc.queryForObject("""
            SELECT COUNT(*) FROM leave_requests
            WHERE employee_id = :e AND status IN ('PENDING', 'APPROVED') AND from_date <= :t AND to_date >= :f
              AND (CAST(:ignore AS BIGINT) IS NULL OR id <> CAST(:ignore AS BIGINT))
            """, new MapSqlParameterSource().addValue("e", employeeId).addValue("f", from).addValue("t", to)
            .addValue("ignore", ignoreId, java.sql.Types.BIGINT), Integer.class);
        if (overlap != null && overlap > 0) throw conflict("توجد إجازة أخرى في نفس الأيام");
    }

    private LeaveDto leaveById(Long id) {
        return jdbc.query(LEAVE_SELECT + " WHERE l.id = :id", new MapSqlParameterSource("id", id), this::leaveRow)
            .stream().findFirst().orElseThrow(() -> notFound("طلب الإجازة غير موجود"));
    }

    private LeaveDto currentLeave(Long employeeId) {
        return jdbc.query(LEAVE_SELECT + """
            WHERE l.employee_id = :e AND l.status = 'APPROVED' AND l.to_date >= :today
            ORDER BY l.from_date LIMIT 1
            """, new MapSqlParameterSource().addValue("e", employeeId).addValue("today", LocalDate.now(STORE_ZONE)),
            this::leaveRow).stream().findFirst().orElse(null);
    }

    private LeaveDto leaveRow(ResultSet rs, int i) throws SQLException {
        LocalDate from = rs.getObject("from_date", LocalDate.class);
        LocalDate to = rs.getObject("to_date", LocalDate.class);
        var decided = rs.getTimestamp("decided_at");
        return new LeaveDto(rs.getLong("id"), rs.getLong("employee_id"), rs.getString("employee_name"), from, to,
            (int) ChronoUnit.DAYS.between(from, to) + 1, rs.getString("reason"), rs.getString("status"),
            rs.getString("decided_by_name"), rs.getString("decision_note"),
            rs.getTimestamp("created_at").toInstant(), decided == null ? null : decided.toInstant());
    }

    // =====================================================================

    String checkPhone(String raw, Long selfId) {
        String p = Phones.normalize(raw);
        if (!p.matches("07\\d{8}")) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
        Integer taken = jdbc.queryForObject("""
            SELECT COUNT(*) FROM users WHERE phone = :p AND (CAST(:self AS BIGINT) IS NULL OR id <> CAST(:self AS BIGINT))
            """, new MapSqlParameterSource().addValue("p", p).addValue("self", selfId, java.sql.Types.BIGINT), Integer.class);
        if (taken != null && taken > 0) throw conflict("رقم الهاتف مستخدم لحساب آخر");
        return p;
    }

    static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static ResponseStatusException bad(String m) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, m); }
    private static ResponseStatusException conflict(String m) { return new ResponseStatusException(HttpStatus.CONFLICT, m); }
    private static ResponseStatusException notFound() { return notFound("الموظف غير موجود"); }
    private static ResponseStatusException notFound(String m) { return new ResponseStatusException(HttpStatus.NOT_FOUND, m); }
}
