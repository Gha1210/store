package com.store.auth;

/** The login throttle's limit, as the API applies it (frontend/src/server/auth.ts). */
public final class LoginThrottle {
    private LoginThrottle() {}

    public static final int MAX_FAILURES = 8;
}
