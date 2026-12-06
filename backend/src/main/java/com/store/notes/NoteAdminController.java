package com.store.notes;

import com.store.common.Sql;
import com.store.common.AuditLog;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Public notes ("الملاحظات العامة"): short messages for the staff (Step 7 shows them), for customers
 * (the storefront in Step 8), or both. A note can stop showing after a chosen day (Amman time).
 */
@RestController
@RequestMapping("/api/admin/notes")
public class NoteAdminController {

    public record Note(Long id, String body, String audience, LocalDate showUntil, boolean active,
                       String authorName, Instant createdAt) {}

    public record NoteRequest(@NotBlank @Size(max = 2000) String body,
                              @Pattern(regexp = "ALL|STAFF|CUSTOMERS") String audience,
                              LocalDate showUntil) {}

    private static final ZoneId STORE_ZONE = ZoneId.of("Asia/Amman");
    private static final String SELECT = """
        SELECT a.id, a.body, a.audience, a.created_at, u.full_name AS author,
               DATE(CONVERT_TZ(a.expires_at, '+00:00', '+03:00')) - INTERVAL 1 DAY AS show_until,
               (a.expires_at IS NULL OR a.expires_at > now()) AS active
        FROM announcements a JOIN users u ON u.id = a.author_id
        """;

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditLog audit;

    public NoteAdminController(NamedParameterJdbcTemplate jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping
    public List<Note> list() {
        return jdbc.query(SELECT + " ORDER BY active DESC, a.created_at DESC LIMIT 200", new MapSqlParameterSource(), this::row);
    }

    @PostMapping
    @Transactional
    public Note create(@Valid @RequestBody NoteRequest r, @AuthenticationPrincipal AuthUser admin) {
        check(r);
        Long id = Sql.insert(jdbc, """
            INSERT INTO announcements (author_id, body, audience, expires_at)
            VALUES (:u, :b, :a, CONVERT_TZ(CAST(:until AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00'))
            """, params(r).addValue("u", admin.id()));
        audit.record(admin.id(), "NOTE_CREATED", "announcement", id, null);
        return get(id);
    }

    @PutMapping("/{id}")
    @Transactional
    public Note update(@PathVariable Long id, @Valid @RequestBody NoteRequest r, @AuthenticationPrincipal AuthUser admin) {
        get(id);
        check(r);
        jdbc.update("""
            UPDATE announcements SET body = :b, audience = :a,
                   expires_at = CONVERT_TZ(CAST(:until AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')
            WHERE id = :id
            """, params(r).addValue("id", id));
        audit.record(admin.id(), "NOTE_UPDATED", "announcement", id, null);
        return get(id);
    }

    @PostMapping("/{id}/delete")
    @Transactional
    public Map<String, Boolean> delete(@PathVariable Long id, @AuthenticationPrincipal AuthUser admin) {
        Note n = get(id);
        jdbc.update("DELETE FROM announcements WHERE id = :id", new MapSqlParameterSource("id", id));
        audit.record(admin.id(), "NOTE_DELETED", "announcement", id, Map.of("body", n.body()));
        return Map.of("deleted", true);
    }

    private Note get(Long id) {
        return jdbc.query(SELECT + " WHERE a.id = :id", new MapSqlParameterSource("id", id), this::row)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "الملاحظة غير موجودة"));
    }

    private static void check(NoteRequest r) {
        if (r.showUntil() != null && r.showUntil().isBefore(LocalDate.now(STORE_ZONE))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ الإخفاء مضى، اختر اليوم أو بعده");
        }
    }

    private static MapSqlParameterSource params(NoteRequest r) {
        return new MapSqlParameterSource().addValue("b", r.body().trim())
            .addValue("a", r.audience() == null ? "ALL" : r.audience())
            .addValue("until", r.showUntil(), java.sql.Types.DATE);
    }

    private Note row(ResultSet rs, int i) throws SQLException {
        return new Note(rs.getLong("id"), rs.getString("body"), rs.getString("audience"),
            rs.getObject("show_until", LocalDate.class), rs.getBoolean("active"), rs.getString("author"),
            rs.getTimestamp("created_at").toInstant());
    }
}
