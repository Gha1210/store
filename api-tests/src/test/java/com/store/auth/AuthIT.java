package com.store.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.store.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AuthIT extends IntegrationTest {

    private Res login(String phone, String password) throws Exception {
        return send(post("/api/auth/login"), Map.of("phone", phone, "password", password), null);
    }

    @Test
    void healthIsPublic() throws Exception {
        Res r = send(get("/api/health"), null, null);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("db").asText()).isEqualTo("UP");
    }

    @Test
    void adminLogsInAndGetsRole() throws Exception {
        Res r = login(ADMIN_PHONE, PASSWORD);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("role").asText()).isEqualTo("ADMIN");
        assertThat(r.body().get("token").asText()).isNotBlank();
    }

    @Test
    void loginAcceptsArabicDigitsAndInternationalFormat() throws Exception {
        assertThat(login("٠٧٩٠٠٠٠٠٠١", PASSWORD).status()).isEqualTo(200);
        assertThat(login("+962790000001", PASSWORD).status()).isEqualTo(200);
        assertThat(login("790000001", PASSWORD).status()).isEqualTo(200);
    }

    @Test
    void wrongPasswordAndUnknownPhoneGiveTheSameArabicError() throws Exception {
        Res bad = login(ADMIN_PHONE, "nope");
        Res unknown = login("0799999999", PASSWORD);
        assertThat(bad.status()).isEqualTo(401);
        assertThat(unknown.status()).isEqualTo(401);
        assertThat(bad.error()).isEqualTo(unknown.error()).contains("كلمة السر");
    }

    @Test
    void blockedUserCannotLogInAndIsToldWhyOnlyWithTheRightPassword() throws Exception {
        db.update("UPDATE users SET status = 'BLOCKED' WHERE id = ?", staffId);
        Res right = login(STAFF_PHONE, PASSWORD);
        assertThat(right.status()).isEqualTo(403);
        assertThat(right.error()).contains("موقوف");
        assertThat(right.body().has("token")).isFalse();

        Res wrong = login(STAFF_PHONE, "nope");
        assertThat(wrong.status()).isEqualTo(401);
        assertThat(wrong.error()).doesNotContain("موقوف");
    }

    @Test
    void deletedUserCannotLogIn() throws Exception {
        db.update("UPDATE users SET deleted_at = now() WHERE id = ?", staffId);
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(401);
    }

    @Test
    void emptyLoginIsRejectedWithArabicMessage() throws Exception {
        Res r = send(post("/api/auth/login"), Map.of(), null);
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).contains("مطلوب");
    }

    @Test
    void meReturnsTheLoggedInUser() throws Exception {
        Res r = send(get("/api/auth/me"), null, token(STAFF_PHONE));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("role").asText()).isEqualTo("EMPLOYEE");
        assertThat(r.body().get("phone").asText()).isEqualTo(STAFF_PHONE);
    }

    @Test
    void adminApiNeedsALogin() throws Exception {
        assertThat(send(get("/api/admin/orders"), null, null).status()).isEqualTo(401);
        assertThat(send(get("/api/admin/orders"), null, "not.a.token").status()).isEqualTo(401);
    }

    @Test
    void employeesCannotUseTheAdminApi() throws Exception {
        for (String path : new String[] {"/api/admin/orders", "/api/admin/products", "/api/admin/dashboard",
                                         "/api/admin/inventory", "/api/admin/approvals"}) {
            Res r = staffGet(path);
            assertThat(r.status()).as(path).isEqualTo(403);
            assertThat(r.error()).contains("صلاحية");
        }
    }

    @Test
    void tokenOfABlockedUserStopsWorking() throws Exception {
        String t = token(STAFF_PHONE);
        db.update("UPDATE users SET status = 'BLOCKED' WHERE id = ?", staffId);
        assertThat(send(get("/api/auth/me"), null, t).status()).isEqualTo(401);
    }
}
