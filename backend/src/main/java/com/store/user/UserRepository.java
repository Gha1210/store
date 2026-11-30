package com.store.user;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByPhoneAndDeletedAtIsNull(String phone);
    boolean existsByRole(Role role);
}
