package com.store.auth;

import com.store.security.JwtService;
import com.store.user.Phones;
import com.store.user.User;
import com.store.user.UserRepository;
import com.store.user.UserStatus;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {

    // One generic message for every failure, so attackers can't tell which phone numbers exist.
    private static final String BAD_LOGIN = "رقم الهاتف أو كلمة السر غير صحيحة";

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwt;

    public AuthService(UserRepository users, PasswordEncoder encoder, JwtService jwt) {
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
    }

    public AuthController.LoginResponse login(String phone, String password) {
        User user = users.findByPhoneAndDeletedAtIsNull(Phones.normalize(phone))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, BAD_LOGIN));
        if (user.getStatus() != UserStatus.ACTIVE || !encoder.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, BAD_LOGIN);
        }
        return new AuthController.LoginResponse(jwt.generate(user), user.getRole().name(), user.getFullName());
    }

    public void changePassword(Long userId, String current, String next) {
        User user = users.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, BAD_LOGIN));
        if (!encoder.matches(current, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "كلمة السر الحالية غير صحيحة");
        }
        if (current.equals(next)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "كلمة السر الجديدة مثل الحالية");
        }
        user.setPasswordHash(encoder.encode(next));
        users.save(user);
    }
}
