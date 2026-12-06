package com.store.staff;

import com.store.security.AuthUser;
import com.store.staff.AdminAccountService.AdminAccount;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Admin accounts. Admin only (/api/admin/**). */
@RestController
@RequestMapping("/api/admin/admins")
public class AdminAccountController {

    /** Admins get 10+ characters, like ADMIN_PASSWORD; myPassword is the acting admin's own password. */
    public record AdminCreate(@NotBlank @Size(max = 120) String fullName, @NotBlank @Size(max = 20) String phone,
                              @NotBlank @Size(min = 10, max = 72) String password, @NotBlank String myPassword) {}
    public record AdminPassword(@NotBlank @Size(min = 10, max = 72) String password, @NotBlank String myPassword) {}
    public record Confirm(@NotBlank String myPassword) {}

    private final AdminAccountService admins;

    public AdminAccountController(AdminAccountService admins) {
        this.admins = admins;
    }

    @GetMapping
    public List<AdminAccount> list(@AuthenticationPrincipal AuthUser me) {
        return admins.list(me);
    }

    @PostMapping
    public List<AdminAccount> create(@Valid @RequestBody AdminCreate r, @AuthenticationPrincipal AuthUser me) {
        return admins.create(r.fullName(), r.phone(), r.password(), r.myPassword(), me);
    }

    @PostMapping("/{id}/password")
    public Map<String, Boolean> password(@PathVariable Long id, @Valid @RequestBody AdminPassword r,
                                         @AuthenticationPrincipal AuthUser me) {
        admins.resetPassword(id, r.password(), r.myPassword(), me);
        return Map.of("ok", true);
    }

    @PostMapping("/{id}/delete")
    public List<AdminAccount> delete(@PathVariable Long id, @Valid @RequestBody Confirm r, @AuthenticationPrincipal AuthUser me) {
        return admins.delete(id, r.myPassword(), me);
    }
}
