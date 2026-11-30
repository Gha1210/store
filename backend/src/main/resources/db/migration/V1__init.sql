-- =====================================================================
-- Store schema (PostgreSQL) - MVP tables + v2 tables (marked)
-- Money: NUMERIC(10,2) in JOD. Timestamps: TIMESTAMPTZ.
-- Soft delete via deleted_at on users, products, orders.
-- =====================================================================

-- ---------- Users & staff ----------
CREATE TABLE users (
    id              BIGSERIAL PRIMARY KEY,
    role            VARCHAR(10)  NOT NULL CHECK (role IN ('ADMIN','EMPLOYEE','CUSTOMER')),
    full_name       VARCHAR(120) NOT NULL,
    phone           VARCHAR(20)  NOT NULL UNIQUE,
    email           VARCHAR(160) UNIQUE,
    password_hash   VARCHAR(100) NOT NULL,
    phone_verified  BOOLEAN      NOT NULL DEFAULT FALSE,
    status          VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','DISABLED')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ
);

CREATE TABLE employee_profiles (
    user_id   BIGINT PRIMARY KEY REFERENCES users(id),
    hired_at  DATE,
    notes     TEXT
);

CREATE TABLE work_schedules (            -- v2
    id           BIGSERIAL PRIMARY KEY,
    employee_id  BIGINT   NOT NULL REFERENCES users(id),
    weekday      SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    start_time   TIME     NOT NULL,
    end_time     TIME     NOT NULL,
    UNIQUE (employee_id, weekday)
);

CREATE TABLE leave_requests (            -- v2
    id           BIGSERIAL PRIMARY KEY,
    employee_id  BIGINT      NOT NULL REFERENCES users(id),
    from_date    DATE        NOT NULL,
    to_date      DATE        NOT NULL,
    reason       TEXT,
    status       VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
    decided_by   BIGINT REFERENCES users(id),
    decision_note TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at   TIMESTAMPTZ
);

-- ---------- Catalog ----------
CREATE TABLE categories (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(80) NOT NULL,
    slug        VARCHAR(80) NOT NULL UNIQUE,
    sort_order  INT NOT NULL DEFAULT 0,
    active      BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE products (
    id               BIGSERIAL PRIMARY KEY,
    category_id      BIGINT NOT NULL REFERENCES categories(id),
    name             VARCHAR(160) NOT NULL,
    description      TEXT,
    wholesale_price  NUMERIC(10,2) NOT NULL CHECK (wholesale_price >= 0),  -- admin only
    sale_price       NUMERIC(10,2) NOT NULL CHECK (sale_price >= 0),
    status           VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','HIDDEN')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ
);

CREATE TABLE product_images (
    id          BIGSERIAL PRIMARY KEY,
    product_id  BIGINT NOT NULL REFERENCES products(id),
    color       VARCHAR(40),                         -- NULL = shared by all colors
    kind        VARCHAR(10) NOT NULL CHECK (kind IN ('FRONT','BACK','EXTRA')),
    url         TEXT NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0
);

-- Inventory lives at variant level: product + color + size
CREATE TABLE product_variants (
    id                   BIGSERIAL PRIMARY KEY,
    product_id           BIGINT NOT NULL REFERENCES products(id),
    color                VARCHAR(40) NOT NULL,
    size                 VARCHAR(20) NOT NULL,
    sku                  VARCHAR(60) UNIQUE,
    stock_qty            INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    low_stock_threshold  INT NOT NULL DEFAULT 2,
    version              BIGINT NOT NULL DEFAULT 0,   -- optimistic locking
    UNIQUE (product_id, color, size)
);

-- Every stock change goes through here (stock_qty is the running total)
CREATE TABLE stock_movements (
    id          BIGSERIAL PRIMARY KEY,
    variant_id  BIGINT NOT NULL REFERENCES product_variants(id),
    delta       INT    NOT NULL,                    -- negative = out, positive = in
    reason      VARCHAR(20) NOT NULL CHECK (reason IN
                ('ORDER_CREATED','ORDER_CANCELLED','ORDER_DELETED','ORDER_EDITED',
                 'RETURNED','REFUSED','MANUAL_ADJUST','RESTOCK')),
    order_id    BIGINT,                              -- FK added after orders
    created_by  BIGINT REFERENCES users(id),
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_mov_variant ON stock_movements(variant_id, created_at);

-- ---------- Orders ----------
CREATE TABLE orders (
    id              BIGSERIAL PRIMARY KEY,
    order_no        VARCHAR(20) NOT NULL UNIQUE,
    source          VARCHAR(10) NOT NULL CHECK (source IN ('WEBSITE','EMPLOYEE','ADMIN')),
    customer_id     BIGINT REFERENCES users(id),          -- NULL when employee enters a social-media customer
    created_by      BIGINT REFERENCES users(id),          -- employee/admin who entered it
    ad_campaign_id  BIGINT,                                -- optional attribution (FK below)

    -- snapshot of customer details at order time
    customer_name   VARCHAR(120) NOT NULL,
    phone           VARCHAR(20)  NOT NULL,
    governorate     VARCHAR(40)  NOT NULL,
    address         TEXT NOT NULL,
    delivery_date   DATE,

    status          VARCHAR(20) NOT NULL DEFAULT 'PREPARING' CHECK (status IN
                    ('PENDING_PAYMENT','PREPARING','SHIPPED','DELIVERED','CANCELLED','RETURNED','REFUSED')),
    payment_method  VARCHAR(10) NOT NULL CHECK (payment_method IN ('COD','CLIQ')),
    payment_status  VARCHAR(20) NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','AWAITING_TRANSFER','PAID')),
    payment_proof_url TEXT,

    items_total     NUMERIC(10,2) NOT NULL,
    delivery_fee    NUMERIC(10,2) NOT NULL,                -- charged to customer (snapshot of setting)
    grand_total     NUMERIC(10,2) NOT NULL,
    delivery_cost   NUMERIC(10,2),                         -- actual courier cost (expense), set by admin

    notes           TEXT,
    delivery_notes  TEXT,                                  -- courier tracking notes
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ
);
CREATE INDEX idx_orders_created   ON orders(created_at);
CREATE INDEX idx_orders_status    ON orders(status, created_at);
CREATE INDEX idx_orders_creator   ON orders(created_by, created_at);
CREATE INDEX idx_orders_phone     ON orders(phone);

ALTER TABLE stock_movements
    ADD CONSTRAINT fk_stock_mov_order FOREIGN KEY (order_id) REFERENCES orders(id);

CREATE TABLE order_items (
    id                    BIGSERIAL PRIMARY KEY,
    order_id              BIGINT NOT NULL REFERENCES orders(id),
    variant_id            BIGINT NOT NULL REFERENCES product_variants(id),
    product_name          VARCHAR(160) NOT NULL,   -- snapshots
    color                 VARCHAR(40)  NOT NULL,
    size                  VARCHAR(20)  NOT NULL,
    qty                   INT NOT NULL CHECK (qty > 0),
    unit_sale_price       NUMERIC(10,2) NOT NULL,  -- price at time of sale
    unit_wholesale_price  NUMERIC(10,2) NOT NULL   -- cost at time of sale (for profit)
);

CREATE TABLE order_status_history (
    id          BIGSERIAL PRIMARY KEY,
    order_id    BIGINT NOT NULL REFERENCES orders(id),
    from_status VARCHAR(20),
    to_status   VARCHAR(20) NOT NULL,
    changed_by  BIGINT REFERENCES users(id),
    note        TEXT,
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Employee requests that need admin approval (order deletion in MVP)
CREATE TABLE approval_requests (
    id            BIGSERIAL PRIMARY KEY,
    type          VARCHAR(20) NOT NULL CHECK (type IN ('DELETE_ORDER')),
    order_id      BIGINT REFERENCES orders(id),
    requested_by  BIGINT NOT NULL REFERENCES users(id),
    reason        TEXT,
    status        VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
    decided_by    BIGINT REFERENCES users(id),
    decision_note TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at    TIMESTAMPTZ
);

-- ---------- Ads (manual entry in v1) ----------
CREATE TABLE ad_campaigns (
    id               BIGSERIAL PRIMARY KEY,
    platform         VARCHAR(12) NOT NULL CHECK (platform IN ('FACEBOOK','INSTAGRAM')),
    name             VARCHAR(160) NOT NULL,
    start_date       DATE NOT NULL,
    end_date         DATE,
    cost             NUMERIC(10,2) NOT NULL DEFAULT 0,
    messages_count   INT NOT NULL DEFAULT 0,
    comments_count   INT NOT NULL DEFAULT 0,
    created_by       BIGINT REFERENCES users(id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE orders
    ADD CONSTRAINT fk_orders_campaign FOREIGN KEY (ad_campaign_id) REFERENCES ad_campaigns(id);

-- ---------- Shared notes, settings, audit ----------
CREATE TABLE announcements (
    id          BIGSERIAL PRIMARY KEY,
    author_id   BIGINT NOT NULL REFERENCES users(id),
    body        TEXT   NOT NULL,
    audience    VARCHAR(10) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STAFF','CUSTOMERS')),
    expires_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE app_settings (
    key    VARCHAR(60) PRIMARY KEY,         -- e.g. delivery_fee, cliq_alias, unconfirmed_hold_limit
    value  TEXT NOT NULL
);

CREATE TABLE audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    BIGINT REFERENCES users(id),
    action      VARCHAR(40) NOT NULL,
    entity      VARCHAR(40) NOT NULL,
    entity_id   BIGINT,
    details     JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_logs(entity, entity_id);

-- ---------- Customer feedback (v2) ----------
CREATE TABLE reviews (                   -- v2
    id           BIGSERIAL PRIMARY KEY,
    product_id   BIGINT NOT NULL REFERENCES products(id),
    customer_id  BIGINT NOT NULL REFERENCES users(id),
    order_id     BIGINT REFERENCES orders(id),
    rating       SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment      TEXT,
    hidden       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE complaints (                -- v2
    id           BIGSERIAL PRIMARY KEY,
    customer_id  BIGINT NOT NULL REFERENCES users(id),
    order_id     BIGINT REFERENCES orders(id),
    subject      VARCHAR(160) NOT NULL,
    body         TEXT NOT NULL,
    status       VARCHAR(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
    reply        TEXT,
    replied_by   BIGINT REFERENCES users(id),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- loyalty_transactions intentionally omitted (points moved to v2 release)

-- ---------- Net profit (reference query) ----------
-- Delivered orders only:
--   SUM((unit_sale_price - unit_wholesale_price) * qty)   -- gross margin
-- + SUM(delivery_fee) - SUM(delivery_cost)               -- delivery net
-- - SUM(ad_campaigns.cost)                                -- ads in the same period
