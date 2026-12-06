package com.store.staff;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.store.IntegrationTest;
import com.store.auth.LoginThrottle;
import com.store.bootstrap.AdminSeeder;
import com.store.common.AuditLog;
import com.store.user.UserRepository;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AdminAccountIT extends IntegrationTest {

    private static final String NEW_PHONE = "0790000009";
    private static final String NEW_PASSWORD = "second-admin-pass";

    @Autowired UserRepository users;
    @Autowired AuditLog audit;

    private Res login(String phone, String password) throws Exception {
        return send(post("/api/auth/login"), Map.of("phone", phone, "password", password), null);
    }

    private Res addAdmin(String myPassword) throws Exception {
        return adminPost("/api/admin/admins",
            Map.of("fullName", "مديرة ثانية", "phone", NEW_PHONE, "password", NEW_PASSWORD, "myPassword", myPassword));
    }

    @Test
    void adminAddsAnotherAdminWhoCanLogInAsAdmin() throws Exception {
        Res r = addAdmin(PASSWORD);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body()).hasSize(2);
        assertThat(r.body().get(0).get("me").asBoolean()).isTrue();
        Res in = login(NEW_PHONE, NEW_PASSWORD);
        assertThat(in.status()).isEqualTo(200);
        assertThat(in.body().get("role").asText()).isEqualTo("ADMIN");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action = 'ADMIN_CREATED'", Integer.class)).isEqualTo(1);
    }

    @Test
    void everyChangeNeedsTheActingAdminsOwnPassword() throws Exception {
        Res r = addAdmin("not-my-password");
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).contains("كلمة السر الخاصة بك");
        assertThat(login(NEW_PHONE, NEW_PASSWORD).status()).isEqualTo(401);
    }

    @Test
    void adminPasswordNeedsTenCharactersAndAFreePhone() throws Exception {
        assertThat(adminPost("/api/admin/admins", Map.of("fullName", "x", "phone", NEW_PHONE, "password", "short-pw",
            "myPassword", PASSWORD)).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/admins", Map.of("fullName", "x", "phone", STAFF_PHONE, "password", NEW_PASSWORD,
            "myPassword", PASSWORD)).status()).isEqualTo(409);
    }

    @Test
    void employeesCannotSeeOrAddAdmins() throws Exception {
        assertThat(staffGet("/api/admin/admins").status()).isEqualTo(403);
        assertThat(staffPost("/api/admin/admins", Map.of("fullName", "x", "phone", NEW_PHONE, "password", NEW_PASSWORD,
            "myPassword", PASSWORD)).status()).isEqualTo(403);
    }

    @Test
    void adminResetsAnotherAdminsPasswordButNotTheirOwnHere() throws Exception {
        long id = addAdmin(PASSWORD).body().get(1).get("id").asLong();
        assertThat(adminPost("/api/admin/admins/" + id + "/password",
            Map.of("password", "reset-by-first", "myPassword", PASSWORD)).status()).isEqualTo(200);
        assertThat(login(NEW_PHONE, "reset-by-first").status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/admins/" + adminId + "/password",
            Map.of("password", "reset-by-first", "myPassword", PASSWORD)).status()).isEqualTo(400);
    }

    @Test
    void adminRemovesAnotherAdminButNeverThemself() throws Exception {
        long id = addAdmin(PASSWORD).body().get(1).get("id").asLong();
        String theirToken = login(NEW_PHONE, NEW_PASSWORD).body().get("token").asText();

        assertThat(adminPost("/api/admin/admins/" + adminId + "/delete", Map.of("myPassword", PASSWORD)).status()).isEqualTo(400);
        Res r = adminPost("/api/admin/admins/" + id + "/delete", Map.of("myPassword", PASSWORD));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body()).hasSize(1);
        assertThat(send(get("/api/admin/admins"), null, theirToken).status()).isEqualTo(401);
        assertThat(login(NEW_PHONE, NEW_PASSWORD).status()).isEqualTo(401);
        // the phone is free again
        assertThat(addAdmin(PASSWORD).status()).isEqualTo(200);
    }

    @Test
    void emergencyResetSetsThePasswordOfTheAdminWithThatPhoneAndUnblocksThem() throws Exception {
        db.update("UPDATE users SET status = 'BLOCKED' WHERE id = ?", adminId);
        for (int i = 0; i < LoginThrottle.MAX_FAILURES; i++) login(ADMIN_PHONE, "forgot");
        new AdminSeeder(users, encoder, audit, throttle, "+962 79 000 0001", "rescue-password-1", "Admin", true).run(null);
        assertThat(login(ADMIN_PHONE, "rescue-password-1").status()).isEqualTo(200);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action = 'ADMIN_PASSWORD_RESET_ENV'", Integer.class)).isEqualTo(1);
    }

    @Test
    void emergencyResetNeverTouchesAnEmployeeOrRunsWithoutTheFlag() throws Exception {
        new AdminSeeder(users, encoder, audit, throttle, STAFF_PHONE, "rescue-password-1", "Admin", true).run(null);
        assertThat(login(STAFF_PHONE, "rescue-password-1").status()).isEqualTo(401);
        new AdminSeeder(users, encoder, audit, throttle, ADMIN_PHONE, "rescue-password-1", "Admin", false).run(null);
        assertThat(login(ADMIN_PHONE, "rescue-password-1").status()).isEqualTo(401);
        assertThat(login(ADMIN_PHONE, PASSWORD).status()).isEqualTo(200);
    }
}
