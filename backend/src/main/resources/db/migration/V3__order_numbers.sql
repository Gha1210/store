-- Step 4: order numbers look like A-YYMMDD-NNN (Amman date + a counter that restarts every day).
-- One row per day; the order service bumps it with an atomic upsert, so two orders never share a number.
CREATE TABLE order_day_counters (
    day        DATE PRIMARY KEY,
    last_value INT  NOT NULL
);
-- Same rule as every other table on Supabase: only the backend (table owner) reaches the data.
ALTER TABLE order_day_counters ENABLE ROW LEVEL SECURITY;

-- The orders list filters by payment state and the admin looks up pending delete requests per order.
CREATE INDEX idx_orders_payment   ON orders(payment_status, created_at);
CREATE INDEX idx_approvals_order  ON approval_requests(order_id, status);
CREATE INDEX idx_status_hist_order ON order_status_history(order_id, changed_at);
