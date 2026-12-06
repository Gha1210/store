-- =====================================================================
-- Store schema (MySQL 8 / MariaDB 10.6+) - MVP tables + v2 tables (marked)
-- Money: DECIMAL(10,2) in JOD. Timestamps: DATETIME(6) holding UTC (the app sets the session to +00:00).
-- Soft delete via deleted_at on users, products, orders.
-- Foreign keys are written as table constraints: MySQL ignores REFERENCES written on a column.
-- `key` (app_settings) is a reserved word and is always written with backticks.
-- =====================================================================

-- ---------- Users & staff ----------
CREATE TABLE users (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    role            VARCHAR(10)  NOT NULL CHECK (role IN ('ADMIN','EMPLOYEE','CUSTOMER')),
    full_name       VARCHAR(120) NOT NULL,
    phone           VARCHAR(20)  NOT NULL UNIQUE,
    email           VARCHAR(160) UNIQUE,
    password_hash   VARCHAR(100) NOT NULL,
    phone_verified  BOOLEAN      NOT NULL DEFAULT FALSE,
    status          VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','DISABLED')),
    created_at      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at      DATETIME(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE employee_profiles (
    user_id   BIGINT PRIMARY KEY,
    hired_at  DATE,
    notes     TEXT,
    CONSTRAINT fk_emp_profile_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE work_schedules (            -- v2
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    employee_id  BIGINT   NOT NULL,
    weekday      SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    start_time   TIME     NOT NULL,
    end_time     TIME     NOT NULL,
    UNIQUE (employee_id, weekday),
    CONSTRAINT fk_schedule_employee FOREIGN KEY (employee_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE leave_requests (            -- v2
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    employee_id  BIGINT      NOT NULL,
    from_date    DATE        NOT NULL,
    to_date      DATE        NOT NULL,
    reason       TEXT,
    status       VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
    decided_by   BIGINT,
    decision_note TEXT,
    created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    decided_at   DATETIME(6),
    CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES users(id),
    CONSTRAINT fk_leave_decider  FOREIGN KEY (decided_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Catalog ----------
CREATE TABLE categories (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(80) NOT NULL,
    slug        VARCHAR(80) NOT NULL UNIQUE,
    sort_order  INT NOT NULL DEFAULT 0,
    active      BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    category_id      BIGINT NOT NULL,
    name             VARCHAR(160) NOT NULL,
    description      TEXT,
    wholesale_price  DECIMAL(10,2) NOT NULL CHECK (wholesale_price >= 0),  -- admin only
    sale_price       DECIMAL(10,2) NOT NULL CHECK (sale_price >= 0),
    status           VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','HIDDEN')),
    created_at       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at       DATETIME(6),
    CONSTRAINT fk_product_category FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_images (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_id  BIGINT NOT NULL,
    color       VARCHAR(40),                         -- NULL = shared by all colors
    kind        VARCHAR(10) NOT NULL CHECK (kind IN ('FRONT','BACK','EXTRA')),
    url         TEXT NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_image_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Inventory lives at variant level: product + color + size
CREATE TABLE product_variants (
    id                   BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_id           BIGINT NOT NULL,
    color                VARCHAR(40) NOT NULL,
    size                 VARCHAR(20) NOT NULL,
    sku                  VARCHAR(60) UNIQUE,
    stock_qty            INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    low_stock_threshold  INT NOT NULL DEFAULT 2,
    version              BIGINT NOT NULL DEFAULT 0,   -- optimistic locking
    UNIQUE (product_id, color, size),
    CONSTRAINT fk_variant_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every stock change goes through here (stock_qty is the running total)
CREATE TABLE stock_movements (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    variant_id  BIGINT NOT NULL,
    delta       INT    NOT NULL,                    -- negative = out, positive = in
    reason      VARCHAR(20) NOT NULL CHECK (reason IN
                ('ORDER_CREATED','ORDER_CANCELLED','ORDER_DELETED','ORDER_EDITED',
                 'RETURNED','REFUSED','MANUAL_ADJUST','RESTOCK')),
    order_id    BIGINT,                              -- FK added after orders
    created_by  BIGINT,
    note        TEXT,
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_stock_mov_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
    CONSTRAINT fk_stock_mov_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_stock_mov_variant ON stock_movements(variant_id, created_at);

-- ---------- Orders ----------
CREATE TABLE orders (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_no        VARCHAR(20) NOT NULL UNIQUE,
    source          VARCHAR(10) NOT NULL CHECK (source IN ('WEBSITE','EMPLOYEE','ADMIN')),
    customer_id     BIGINT,                                -- NULL when employee enters a social-media customer
    created_by      BIGINT,                                -- employee/admin who entered it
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

    items_total     DECIMAL(10,2) NOT NULL,
    delivery_fee    DECIMAL(10,2) NOT NULL,                -- charged to customer (snapshot of setting)
    grand_total     DECIMAL(10,2) NOT NULL,
    delivery_cost   DECIMAL(10,2),                         -- actual courier cost (expense), set by admin

    notes           TEXT,
    delivery_notes  TEXT,                                  -- courier tracking notes
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at      DATETIME(6),
    CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES users(id),
    CONSTRAINT fk_orders_creator  FOREIGN KEY (created_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_orders_created   ON orders(created_at);
CREATE INDEX idx_orders_status    ON orders(status, created_at);
CREATE INDEX idx_orders_creator   ON orders(created_by, created_at);
CREATE INDEX idx_orders_phone     ON orders(phone);

ALTER TABLE stock_movements
    ADD CONSTRAINT fk_stock_mov_order FOREIGN KEY (order_id) REFERENCES orders(id);

CREATE TABLE order_items (
    id                    BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id              BIGINT NOT NULL,
    variant_id            BIGINT NOT NULL,
    product_name          VARCHAR(160) NOT NULL,   -- snapshots
    color                 VARCHAR(40)  NOT NULL,
    size                  VARCHAR(20)  NOT NULL,
    qty                   INT NOT NULL CHECK (qty > 0),
    unit_sale_price       DECIMAL(10,2) NOT NULL,  -- price at time of sale
    unit_wholesale_price  DECIMAL(10,2) NOT NULL,  -- cost at time of sale (for profit)
    CONSTRAINT fk_item_order   FOREIGN KEY (order_id)   REFERENCES orders(id),
    CONSTRAINT fk_item_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_status_history (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id    BIGINT NOT NULL,
    from_status VARCHAR(20),
    to_status   VARCHAR(20) NOT NULL,
    changed_by  BIGINT,
    note        TEXT,
    changed_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_status_hist_order FOREIGN KEY (order_id)   REFERENCES orders(id),
    CONSTRAINT fk_status_hist_user  FOREIGN KEY (changed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Employee requests that need admin approval (order deletion in MVP)
CREATE TABLE approval_requests (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    type          VARCHAR(20) NOT NULL CHECK (type IN ('DELETE_ORDER')),
    order_id      BIGINT,
    requested_by  BIGINT NOT NULL,
    reason        TEXT,
    status        VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
    decided_by    BIGINT,
    decision_note TEXT,
    created_at    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    decided_at    DATETIME(6),
    CONSTRAINT fk_approval_order     FOREIGN KEY (order_id)     REFERENCES orders(id),
    CONSTRAINT fk_approval_requester FOREIGN KEY (requested_by) REFERENCES users(id),
    CONSTRAINT fk_approval_decider   FOREIGN KEY (decided_by)   REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Ads (manual entry in v1) ----------
CREATE TABLE ad_campaigns (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    platform         VARCHAR(12) NOT NULL CHECK (platform IN ('FACEBOOK','INSTAGRAM')),
    name             VARCHAR(160) NOT NULL,
    start_date       DATE NOT NULL,
    end_date         DATE,
    cost             DECIMAL(10,2) NOT NULL DEFAULT 0,
    messages_count   INT NOT NULL DEFAULT 0,
    comments_count   INT NOT NULL DEFAULT 0,
    created_by       BIGINT,
    created_at       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_campaign_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE orders
    ADD CONSTRAINT fk_orders_campaign FOREIGN KEY (ad_campaign_id) REFERENCES ad_campaigns(id);

-- ---------- Shared notes, settings, audit ----------
CREATE TABLE announcements (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    author_id   BIGINT NOT NULL,
    body        TEXT   NOT NULL,
    audience    VARCHAR(10) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL','STAFF','CUSTOMERS')),
    expires_at  DATETIME(6),
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_announcement_author FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_settings (
    `key`  VARCHAR(60) PRIMARY KEY,         -- e.g. delivery_fee, cliq_alias, unconfirmed_hold_limit
    value  TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_logs (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    actor_id    BIGINT,
    action      VARCHAR(40) NOT NULL,
    entity      VARCHAR(40) NOT NULL,
    entity_id   BIGINT,
    details     JSON,
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_audit_entity ON audit_logs(entity, entity_id);

-- ---------- Customer feedback (v2) ----------
CREATE TABLE reviews (                   -- v2
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_id   BIGINT NOT NULL,
    customer_id  BIGINT NOT NULL,
    order_id     BIGINT,
    rating       SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment      TEXT,
    hidden       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_review_product  FOREIGN KEY (product_id)  REFERENCES products(id),
    CONSTRAINT fk_review_customer FOREIGN KEY (customer_id) REFERENCES users(id),
    CONSTRAINT fk_review_order    FOREIGN KEY (order_id)    REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE complaints (                -- v2
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    customer_id  BIGINT NOT NULL,
    order_id     BIGINT,
    subject      VARCHAR(160) NOT NULL,
    body         TEXT NOT NULL,
    status       VARCHAR(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
    reply        TEXT,
    replied_by   BIGINT,
    created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_complaint_customer FOREIGN KEY (customer_id) REFERENCES users(id),
    CONSTRAINT fk_complaint_order    FOREIGN KEY (order_id)    REFERENCES orders(id),
    CONSTRAINT fk_complaint_replier  FOREIGN KEY (replied_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- loyalty_transactions intentionally omitted (points moved to v2 release)

-- ---------- Net profit (reference query) ----------
-- Delivered orders only:
--   SUM((unit_sale_price - unit_wholesale_price) * qty)   -- gross margin
-- + SUM(delivery_fee) - SUM(delivery_cost)               -- delivery net
-- - SUM(ad_campaigns.cost)                                -- ads in the same period
