package com.store.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.store.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;

class LoginThrottleIT extends IntegrationTest {

    private Res login(String phone, String password) throws Exception {
        return send(post("/api/auth/login"), Map.of("phone", phone, "password", password), null);
    }

    @Test
    void tooManyWrongPasswordsLockThePhoneEvenForTheRightPassword() throws Exception {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES; i++) {
            assertThat(login(STAFF_PHONE, "wrong-" + i).status()).isEqualTo(401);
        }
        Res locked = login(STAFF_PHONE, PASSWORD);
        assertThat(locked.status()).isEqualTo(429);
        assertThat(locked.error()).contains("حاول بعد");
        // other phones are not affected
        assertThat(login(ADMIN_PHONE, PASSWORD).status()).isEqualTo(200);
    }

    @Test
    void unknownPhonesAreLockedTheSameWaySoTheAnswerRevealsNothing() throws Exception {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES; i++) login("0799999999", "x");
        assertThat(login("0799999999", "x").status()).isEqualTo(429);
    }

    @Test
    void theCountUsesTheNormalisedPhone() throws Exception {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES; i++) login(i % 2 == 0 ? STAFF_PHONE : "+962790000002", "x");
        assertThat(login("٠٧٩٠٠٠٠٠٠٢", PASSWORD).status()).isEqualTo(429);
    }

    @Test
    void aRightPasswordBeforeTheLimitClearsTheCount() throws Exception {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES - 1; i++) login(STAFF_PHONE, "x");
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(200);
        for (int i = 0; i < LoginThrottle.MAX_FAILURES - 1; i++) login(STAFF_PHONE, "x");
        assertThat(login(STAFF_PHONE, PASSWORD).status()).isEqualTo(200);
    }

    @Test
    void anAdminResettingTheEmployeePasswordUnlocksIt() throws Exception {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES; i++) login(STAFF_PHONE, "x");
        assertThat(adminPost("/api/admin/employees/" + staffId + "/password", Map.of("password", "brand-new-pass"))
            .status()).isEqualTo(200);
        assertThat(login(STAFF_PHONE, "brand-new-pass").status()).isEqualTo(200);
    }
}
