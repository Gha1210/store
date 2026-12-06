-- Step 8: customer storefront.
-- max_open_orders: how many website orders one phone may have open (waiting payment, preparing, shipped)
-- at the same time. 0 = no limit. Orders entered by staff are not counted and not limited.
INSERT IGNORE INTO app_settings (`key`, value) VALUES ('max_open_orders', '2');

-- Phones the admin has blocked from ordering on the website (and from opening a customer account).
-- Guests have no account, so the block is on the phone number itself.
CREATE TABLE blocked_phones (
    phone       VARCHAR(20) PRIMARY KEY,
    reason      TEXT,
    blocked_by  BIGINT,
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_blocked_by FOREIGN KEY (blocked_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- storefront listing: active, not deleted products, newest first
CREATE INDEX idx_products_shop ON products(category_id, status, created_at);
-- "my orders" for a signed-in customer: orders(customer_id) is already indexed by its foreign key
CREATE INDEX idx_orders_customer ON orders(customer_id, created_at);
