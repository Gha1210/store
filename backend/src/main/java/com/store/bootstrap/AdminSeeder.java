package com.store.bootstrap;

import com.store.auth.LoginThrottle;
import com.store.common.AuditLog;
import com.store.user.Phones;
import com.store.user.Role;
import com.store.user.User;
import com.store.user.UserRepository;
import com.store.user.UserStatus;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Creates the first admin from ADMIN_PHONE / ADMIN_PASSWORD, only when no admin exists yet.
 *
 * Emergency way back in, for when every admin has forgotten their password: start the backend once with
 * ADMIN_RESET=true. The admin whose phone is ADMIN_PHONE then gets ADMIN_PASSWORD as their password and is
 * un-blocked. Remove ADMIN_RESET straight after, or every restart sets the password back again.
 */
@Component
public class AdminSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeeder.class);

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final String phone;
    private final String password;
    private final String name;
    private final boolean reset;
    private final AuditLog audit;
    private final LoginThrottle throttle;

    public AdminSeeder(UserRepository users, PasswordEncoder encoder, AuditLog audit, LoginThrottle throttle,
                       @Value("${app.admin.phone:}") String phone,
                       @Value("${app.admin.password:}") String password,
                       @Value("${app.admin.name:Admin}") String name,
                       @Value("${app.admin.reset:false}") boolean reset) {
        this.users = users;
        this.encoder = encoder;
        this.audit = audit;
        this.throttle = throttle;
        this.phone = phone;
        this.password = password;
        this.name = name;
        this.reset = reset;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (users.existsByRole(Role.ADMIN)) {
            if (reset) resetPassword();
            return;
        }
        if (phone.isBlank() || password.isBlank()) {
            log.warn("No admin exists and ADMIN_PHONE / ADMIN_PASSWORD are not set: nobody can log in yet.");
            return;
        }
        if (password.length() < 10) {
            throw new IllegalStateException("ADMIN_PASSWORD must be at least 10 characters");
        }
        User admin = new User();
        admin.setRole(Role.ADMIN);
        admin.setFullName(name);
        admin.setPhone(Phones.normalize(phone));
        admin.setPasswordHash(encoder.encode(password));
        admin.setPhoneVerified(true);
        users.save(admin);
        log.info("First admin created for phone {}", admin.getPhone());
    }

    private void resetPassword() {
        if (phone.isBlank() || password.length() < 10) {
            log.error("ADMIN_RESET is on but ADMIN_PHONE / ADMIN_PASSWORD (10+ characters) are not set: nothing was reset.");
            return;
        }
        String p = Phones.normalize(phone);
        User admin = users.findByPhoneAndDeletedAtIsNull(p).filter(u -> u.getRole() == Role.ADMIN).orElse(null);
        if (admin == null) {
            log.error("ADMIN_RESET is on but no admin has phone {}: nothing was reset.", p);
            return;
        }
        admin.setPasswordHash(encoder.encode(password));
        admin.setStatus(UserStatus.ACTIVE);
        users.save(admin);
        throttle.reset(p);
        audit.record(admin.getId(), "ADMIN_PASSWORD_RESET_ENV", "user", admin.getId(), Map.of("phone", p));
        log.warn("ADMIN_RESET: password reset for admin {}. Remove ADMIN_RESET now, or every restart resets it again.", p);
    }
}
