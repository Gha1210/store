-- Step 6: employees, schedules, leave, campaigns, public notes, settings.
-- The tables exist since V1; this adds the store WhatsApp setting (was hard-coded on the shipping label)
-- and indexes for the new admin screens.

INSERT INTO app_settings (key, value) VALUES ('store_whatsapp', '0777208145')
ON CONFLICT (key) DO NOTHING;

CREATE INDEX idx_leave_status      ON leave_requests(status, from_date);
CREATE INDEX idx_leave_employee    ON leave_requests(employee_id, from_date);
CREATE INDEX idx_orders_campaign   ON orders(ad_campaign_id) WHERE ad_campaign_id IS NOT NULL;
CREATE INDEX idx_announcements_new ON announcements(created_at);
