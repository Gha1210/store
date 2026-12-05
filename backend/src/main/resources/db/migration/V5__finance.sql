-- Finance: the cash box, employee salaries, and daily vs. whole-campaign ad budgets (agreed 2026-12-05).
--
-- The cash box balance is not stored. It is worked out from:
--   + cash_entries (OPENING, DEPOSIT)            - cash_entries (WITHDRAWAL, EXPENSE, SALARY, PURCHASE)
--   + settled orders: DELIVERED = grand_total - delivery_cost; RETURNED / REFUSED = delivery_fee - delivery_cost
--   - ad campaigns, day by day up to today
-- PURCHASE rows are written automatically when stock is added (RESTOCK), at the product's wholesale price.

ALTER TABLE employee_profiles
    ADD COLUMN salary NUMERIC(10,2) CHECK (salary >= 0);              -- monthly, JOD

ALTER TABLE ad_campaigns
    ADD COLUMN budget_type  VARCHAR(10) NOT NULL DEFAULT 'TOTAL' CHECK (budget_type IN ('DAILY','TOTAL')),
    ADD COLUMN daily_budget NUMERIC(10,2) CHECK (daily_budget >= 0);  -- set when budget_type = DAILY
-- For DAILY campaigns `cost` holds daily_budget x days when the end date is known, else 0 (worked out live).

CREATE TABLE cash_entries (
    id                 BIGSERIAL PRIMARY KEY,
    kind               VARCHAR(12)   NOT NULL CHECK (kind IN
                       ('OPENING','DEPOSIT','WITHDRAWAL','EXPENSE','SALARY','PURCHASE')),
    amount             NUMERIC(10,2) NOT NULL CHECK (amount > 0),        -- always positive; kind gives the sign
    entry_date         DATE          NOT NULL,                           -- Amman calendar day
    category           VARCHAR(40),                                      -- EXPENSE: rent, packaging, ...
    note               TEXT,
    employee_id        BIGINT REFERENCES users(id),                      -- SALARY
    salary_month       DATE,                                             -- SALARY: first day of the month paid for
    variant_id         BIGINT REFERENCES product_variants(id),           -- PURCHASE
    stock_movement_id  BIGINT REFERENCES stock_movements(id),            -- PURCHASE
    qty                INT,                                              -- PURCHASE
    unit_cost          NUMERIC(10,2),                                    -- PURCHASE: wholesale price at the time
    created_by         BIGINT REFERENCES users(id),
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    deleted_at         TIMESTAMPTZ,
    CHECK (kind <> 'SALARY'   OR (employee_id IS NOT NULL AND salary_month IS NOT NULL)),
    CHECK (kind <> 'EXPENSE'  OR category IS NOT NULL),
    CHECK (kind <> 'PURCHASE' OR (variant_id IS NOT NULL AND qty > 0 AND unit_cost IS NOT NULL))
);
CREATE INDEX idx_cash_date ON cash_entries(entry_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_cash_employee ON cash_entries(employee_id, salary_month) WHERE employee_id IS NOT NULL;
-- one salary payment per employee per month, and a single opening balance
CREATE UNIQUE INDEX uq_cash_salary ON cash_entries(employee_id, salary_month) WHERE kind = 'SALARY' AND deleted_at IS NULL;
CREATE UNIQUE INDEX uq_cash_opening ON cash_entries((kind)) WHERE kind = 'OPENING' AND deleted_at IS NULL;

-- Same as every other table on Supabase: only the backend reaches the data.
ALTER TABLE cash_entries ENABLE ROW LEVEL SECURITY;
