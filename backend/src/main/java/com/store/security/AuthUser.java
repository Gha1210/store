package com.store.security;

import com.store.user.Role;

/** The logged-in user as seen by controllers (@AuthenticationPrincipal). */
public record AuthUser(Long id, Role role) {}
