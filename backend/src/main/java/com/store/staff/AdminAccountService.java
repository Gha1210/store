package com.store.staff;

import com.store.common.Sql;
import com.store.auth.LoginThrottle;
import com.store.common.AuditLog;
import com.store.security.AuthUser;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Other admin accounts. Every change asks for the acting admin's own password again, so a session left
 * open on a shared phone cannot quietly add an admin. An admin cannot remove themself, so one always stays.
 * The first admin still comes from ADMIN_PHONE / ADMIN_PASSWORD (see AdminSeeder).
 */
@Service
public class AdminAccountService {

    public record AdminAccount(Long id, String fullName, String phone, String status, Instant createdAt, boolean me) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final AuditLog audit;
    private final StaffService staff;
    private final LoginThrottle throttle;

    public AdminAccountService(NamedParameterJdbcTemplate jdbc, PasswordEncoder encoder, AuditLog audit,
                               StaffService staff, LoginThrottle throttle) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.audit = audit;
        this.staff = staff;
        this.throttle = throttle;
    }

    public List<AdminAccount> list(AuthUser me) {
        return jdbc.query("""
            SELECT id, full_name, phone, status, created_at FROM users
            WHERE role = 'ADMIN' AND deleted_at IS NULL ORDER BY created_at, id
            """, new MapSqlParameterSource(), (rs, i) -> new AdminAccount(rs.getLong("id"), rs.getString("full_name"),
                rs.getString("phone"), rs.getString("status"), rs.getTimestamp("created_at").toInstant(),
                rs.getLong("id") == me.id()));
    }

    @Transactional
    public List<AdminAccount> create(String fullName, String phone, String password, String myPassword, AuthUser me) {
        confirm(me, myPassword);
        String p = staff.checkPhone(phone, null);
        Long id = Sql.insert(jdbc, """
            INSERT INTO users (role, full_name, phone, password_hash, phone_verified)
            VALUES ('ADMIN', :name, :phone, :hash, TRUE)
            """, new MapSqlParameterSource().addValue("name", fullName.trim()).addValue("phone", p)
            .addValue("hash", encoder.encode(password)));
        audit.record(me.id(), "ADMIN_CREATED", "user", id, Map.of("name", fullName.trim(), "phone", p));
        return list(me);
    }

    @Transactional
    public void resetPassword(Long id, String password, String myPassword, AuthUser me) {
        confirm(me, myPassword);
        AdminAccount a = other(id, me, "لتغيير كلمة السر الخاصة بك استخدم البطاقة «كلمة السر الخاصة بك».");
        jdbc.update("UPDATE users SET password_hash = :h WHERE id = :id",
            new MapSqlParameterSource().addValue("h", encoder.encode(password)).addValue("id", id));
        throttle.reset(a.phone());
        audit.record(me.id(), "ADMIN_PASSWORD_RESET", "user", id, null);
    }

    /** Soft delete, like an employee: the phone gets a suffix so it can be used again. */
    @Transactional
    public List<AdminAccount> delete(Long id, String myPassword, AuthUser me) {
        confirm(me, myPassword);
        AdminAccount a = other(id, me, "لا يمكنك حذف حسابك أنت.");
        jdbc.update("""
            UPDATE users SET deleted_at = now(), status = 'DISABLED', phone = CONCAT(LEFT(phone, 10), '~', id)
            WHERE id = :id
            """, new MapSqlParameterSource("id", id));
        audit.record(me.id(), "ADMIN_DELETED", "user", id, Map.of("name", a.fullName(), "phone", a.phone()));
        return list(me);
    }

    private void confirm(AuthUser me, String myPassword) {
        String hash = jdbc.queryForObject("SELECT password_hash FROM users WHERE id = :id",
            new MapSqlParameterSource("id", me.id()), String.class);
        if (myPassword == null || !encoder.matches(myPassword, hash)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "كلمة السر الخاصة بك غير صحيحة");
        }
    }

    private AdminAccount other(Long id, AuthUser me, String selfMessage) {
        if (id.equals(me.id())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, selfMessage);
        return list(me).stream().filter(a -> a.id().equals(id)).findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "حساب المدير غير موجود"));
    }
}
