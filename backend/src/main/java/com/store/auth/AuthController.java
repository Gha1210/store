package com.store.auth;

import com.store.security.AuthUser;
import com.store.user.User;
import com.store.user.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public record LoginRequest(@NotBlank String phone, @NotBlank String password) {}
    public record LoginResponse(String token, String role, String fullName) {}
    public record PasswordChange(@NotBlank String currentPassword,
                                 @NotBlank @jakarta.validation.constraints.Size(min = 8, max = 72) String newPassword) {}

    private final AuthService auth;
    private final UserRepository users;

    public AuthController(AuthService auth, UserRepository users) {
        this.auth = auth;
        this.users = users;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest req) {
        return auth.login(req.phone(), req.password());
    }

    @GetMapping("/me")
    public Map<String, Object> me(@AuthenticationPrincipal AuthUser current) {
        User u = users.findById(current.id())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        return Map.of("id", u.getId(), "fullName", u.getFullName(), "phone", u.getPhone(), "role", u.getRole().name());
    }

    /** Any logged-in user changes their own password; the current one is checked first. */
    @PostMapping("/password")
    public Map<String, Boolean> changePassword(@Valid @RequestBody PasswordChange req, @AuthenticationPrincipal AuthUser current) {
        auth.changePassword(current.id(), req.currentPassword(), req.newPassword());
        return Map.of("ok", true);
    }
}
