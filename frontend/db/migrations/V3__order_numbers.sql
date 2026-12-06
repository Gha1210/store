-- Step 4: order numbers look like A-YYMMDD-NNN (Amman date + a counter that restarts every day).
-- One row per day; the order service bumps it with an atomic upsert, so two orders never share a number.
-- (`last_value` is a reserved word in MySQL 8, so it is always written with backticks.)
CREATE TABLE order_day_counters (
    day          DATE PRIMARY KEY,
    `last_value` INT  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The orders list filters by payment state and the admin looks up pending delete requests per order.
CREATE INDEX idx_orders_payment   ON orders(payment_status, created_at);
CREATE INDEX idx_approvals_order  ON approval_requests(order_id, status);
CREATE INDEX idx_status_hist_order ON order_status_history(order_id, changed_at);
