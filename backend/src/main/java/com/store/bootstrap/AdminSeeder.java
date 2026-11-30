package com.store.bootstrap;

import com.store.user.Phones;
import com.store.user.Role;
import com.store.user.User;
import com.store.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** Creates the first admin from ADMIN_PHONE / ADMIN_PASSWORD, only when no admin exists yet. */
@Component
public class AdminSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeeder.class);

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final String phone;
    private final String password;
    private final String name;

    public AdminSeeder(UserRepository users, PasswordEncoder encoder,
                       @Value("${app.admin.phone:}") String phone,
                       @Value("${app.admin.password:}") String password,
                       @Value("${app.admin.name:Admin}") String name) {
        this.users = users;
        this.encoder = encoder;
        this.phone = phone;
        this.password = password;
        this.name = name;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (users.existsByRole(Role.ADMIN)) return;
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
}
