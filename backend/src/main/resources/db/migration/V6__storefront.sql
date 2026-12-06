-- Step 8: customer storefront.
-- max_open_orders: how many website orders one phone may have open (waiting payment, preparing, shipped)
-- at the same time. 0 = no limit. Orders entered by staff are not counted and not limited.
INSERT INTO app_settings (key, value) VALUES ('max_open_orders', '2')
ON CONFLICT (key) DO NOTHING;

-- Phones the admin has blocked from ordering on the website (and from opening a customer account).
-- Guests have no account, so the block is on the phone number itself.
CREATE TABLE blocked_phones (
    phone       VARCHAR(20) PRIMARY KEY,
    reason      TEXT,
    blocked_by  BIGINT REFERENCES users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- storefront listing: active, not deleted products, newest first
CREATE INDEX idx_products_shop ON products(category_id, created_at DESC)
    WHERE deleted_at IS NULL AND status = 'ACTIVE';
-- "my orders" for a signed-in customer
CREATE INDEX idx_orders_customer ON orders(customer_id, created_at) WHERE customer_id IS NOT NULL;
