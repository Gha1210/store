-- MySQL has no transaction-scoped advisory lock (PostgreSQL's pg_advisory_xact_lock).
-- Checkout locks one row per phone here instead, so two checkouts from the same phone run one after the other
-- (blocked-phone and open-order-limit checks stay correct). The lock ends with the transaction.
CREATE TABLE checkout_locks (
    phone  VARCHAR(20) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
