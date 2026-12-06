-- Finance: the cash box, employee salaries, and daily vs. whole-campaign ad budgets (agreed 2026-12-05).
--
-- The cash box balance is not stored. It is worked out from:
--   + cash_entries (OPENING, DEPOSIT)            - cash_entries (WITHDRAWAL, EXPENSE, SALARY, PURCHASE)
--   + settled orders: DELIVERED = grand_total - delivery_cost; RETURNED / REFUSED = delivery_fee - delivery_cost
--   - ad campaigns, day by day up to today
-- PURCHASE rows are written automatically when stock is added (RESTOCK), at the product's wholesale price.

ALTER TABLE employee_profiles
    ADD COLUMN salary DECIMAL(10,2) CHECK (salary >= 0);              -- monthly, JOD

ALTER TABLE ad_campaigns
    ADD COLUMN budget_type  VARCHAR(10) NOT NULL DEFAULT 'TOTAL' CHECK (budget_type IN ('DAILY','TOTAL')),
    ADD COLUMN daily_budget DECIMAL(10,2) CHECK (daily_budget >= 0);  -- set when budget_type = DAILY
-- For DAILY campaigns `cost` holds daily_budget x days when the end date is known, else 0 (worked out live).

CREATE TABLE cash_entries (
    id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
    kind               VARCHAR(12)   NOT NULL CHECK (kind IN
                       ('OPENING','DEPOSIT','WITHDRAWAL','EXPENSE','SALARY','PURCHASE')),
    amount             DECIMAL(10,2) NOT NULL CHECK (amount > 0),        -- always positive; kind gives the sign
    entry_date         DATE          NOT NULL,                           -- Amman calendar day
    category           VARCHAR(40),                                      -- EXPENSE: rent, packaging, ...
    note               TEXT,
    employee_id        BIGINT,                                           -- SALARY
    salary_month       DATE,                                             -- SALARY: first day of the month paid for
    variant_id         BIGINT,                                           -- PURCHASE
    stock_movement_id  BIGINT,                                           -- PURCHASE
    qty                INT,                                              -- PURCHASE
    unit_cost          DECIMAL(10,2),                                    -- PURCHASE: wholesale price at the time
    created_by         BIGINT,
    created_at         DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at         DATETIME(6),
    -- MySQL has no partial unique indexes. These two columns are NULL except on the rows the rules cover,
    -- and NULLs never clash, so the unique keys below act like "WHERE kind = ... AND deleted_at IS NULL".
    salary_guard       VARCHAR(40) AS (CASE WHEN kind = 'SALARY' AND deleted_at IS NULL
                                            THEN CONCAT(employee_id, '|', salary_month) END) STORED,
    opening_guard      TINYINT     AS (CASE WHEN kind = 'OPENING' AND deleted_at IS NULL THEN 1 END) STORED,
    CHECK (kind <> 'SALARY'   OR (employee_id IS NOT NULL AND salary_month IS NOT NULL)),
    CHECK (kind <> 'EXPENSE'  OR category IS NOT NULL),
    CHECK (kind <> 'PURCHASE' OR (variant_id IS NOT NULL AND qty > 0 AND unit_cost IS NOT NULL)),
    CONSTRAINT fk_cash_employee FOREIGN KEY (employee_id)       REFERENCES users(id),
    CONSTRAINT fk_cash_variant  FOREIGN KEY (variant_id)        REFERENCES product_variants(id),
    CONSTRAINT fk_cash_movement FOREIGN KEY (stock_movement_id) REFERENCES stock_movements(id),
    CONSTRAINT fk_cash_creator  FOREIGN KEY (created_by)        REFERENCES users(id),
    -- one salary payment per employee per month, and a single opening balance
    CONSTRAINT uq_cash_salary  UNIQUE (salary_guard),
    CONSTRAINT uq_cash_opening UNIQUE (opening_guard)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_cash_date ON cash_entries(entry_date, deleted_at);
CREATE INDEX idx_cash_employee ON cash_entries(employee_id, salary_month);
