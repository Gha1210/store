package com.store.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Slows down password guessing: after MAX_FAILURES wrong passwords for one phone number within WINDOW,
 * that phone may not try again until the window has passed. Counted per phone, not per IP, because staff
 * and customers both log in through the Next.js server, so the backend sees one IP for everybody.
 * Unknown phones are counted the same way, so the answer never reveals whether a number has an account.
 * Kept in memory: a restart clears it, which is fine for one backend instance.
 */
@Component
public class LoginThrottle {

    public static final int MAX_FAILURES = 8;
    public static final Duration WINDOW = Duration.ofMinutes(15);
    private static final int CLEANUP_ABOVE = 10_000;

    private record Entry(int failures, Instant firstFailure) {}

    private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();
    private final Clock clock;

    @Autowired
    public LoginThrottle() {
        this(Clock.systemUTC());
    }

    LoginThrottle(Clock clock) {
        this.clock = clock;
    }

    /** Minutes until this phone may try again, or 0 when it may try now. */
    public long lockedMinutes(String phone) {
        Entry e = entries.get(phone);
        if (e == null || e.failures() < MAX_FAILURES) return 0;
        Duration left = Duration.between(clock.instant(), e.firstFailure().plus(WINDOW));
        if (left.isNegative() || left.isZero()) {
            entries.remove(phone, e);
            return 0;
        }
        return Math.max(1, (left.toSeconds() + 59) / 60);
    }

    public void failed(String phone) {
        Instant now = clock.instant();
        entries.compute(phone, (k, e) -> e == null || e.firstFailure().plus(WINDOW).isBefore(now)
            ? new Entry(1, now) : new Entry(e.failures() + 1, e.firstFailure()));
        if (entries.size() > CLEANUP_ABOVE) {
            entries.entrySet().removeIf(x -> x.getValue().firstFailure().plus(WINDOW).isBefore(now));
        }
    }

    /** A right password, or an admin setting a new one, wipes the count. */
    public void reset(String phone) {
        entries.remove(phone);
    }

    /** For tests. */
    public void clear() {
        entries.clear();
    }
}
