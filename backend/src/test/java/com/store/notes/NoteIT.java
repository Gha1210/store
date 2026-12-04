package com.store.notes;

import static org.assertj.core.api.Assertions.assertThat;

import com.store.IntegrationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class NoteIT extends IntegrationTest {

    private final LocalDate today = LocalDate.now(ZoneId.of("Asia/Amman"));

    @Test
    void createWithAudienceAndShowUntil() throws Exception {
        Res r = adminPost("/api/admin/notes", Map.of("body", "الدوام يبدأ ١٠ صباحاً", "audience", "STAFF",
            "showUntil", today.plusDays(2).toString()));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("audience").asText()).isEqualTo("STAFF");
        assertThat(r.body().get("showUntil").asText()).isEqualTo(today.plusDays(2).toString());
        assertThat(r.body().get("active").asBoolean()).isTrue();
        assertThat(r.body().get("authorName").asText()).isEqualTo("Test Admin");
    }

    @Test
    void showUntilTodayStaysActiveUntilAmmanMidnight() throws Exception {
        Res r = adminPost("/api/admin/notes", Map.of("body", "عرض اليوم", "showUntil", today.toString()));
        assertThat(r.body().get("active").asBoolean()).isTrue();
        assertThat(r.body().get("audience").asText()).isEqualTo("ALL");
    }

    @Test
    void expiredNotesAreListedAsInactive() throws Exception {
        long id = adminPost("/api/admin/notes", Map.of("body", "قديم")).body().get("id").asLong();
        db.update("UPDATE announcements SET expires_at = now() - interval '1 hour' WHERE id = ?", id);
        adminPost("/api/admin/notes", Map.of("body", "جديد"));
        var list = adminGet("/api/admin/notes").body();
        assertThat(list.get(0).get("body").asText()).isEqualTo("جديد");
        assertThat(list.get(1).get("active").asBoolean()).isFalse();
    }

    @Test
    void validationUpdateDelete() throws Exception {
        assertThat(adminPost("/api/admin/notes", Map.of("body", " ")).error()).contains("مطلوب");
        assertThat(adminPost("/api/admin/notes", Map.of("body", "x", "audience", "EVERYONE")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/notes", Map.of("body", "x", "showUntil", today.minusDays(1).toString())).error())
            .contains("مضى");

        long id = adminPost("/api/admin/notes", Map.of("body", "أ")).body().get("id").asLong();
        var upd = new HashMap<String, Object>(Map.of("body", "ب", "audience", "CUSTOMERS"));
        upd.put("showUntil", null);
        assertThat(adminPut("/api/admin/notes/" + id, upd).body().get("body").asText()).isEqualTo("ب");
        assertThat(adminPost("/api/admin/notes/" + id + "/delete", null).status()).isEqualTo(200);
        assertThat(adminGet("/api/admin/notes").body()).isEmpty();
        assertThat(adminPost("/api/admin/notes/" + id + "/delete", null).status()).isEqualTo(404);
    }
}
