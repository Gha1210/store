-- Step 6: employees, schedules, leave, campaigns, public notes, settings.
-- The tables exist since V1; this adds the store WhatsApp setting (was hard-coded on the shipping label)
-- and indexes for the new admin screens.

INSERT IGNORE INTO app_settings (`key`, value) VALUES ('store_whatsapp', '0777208145');

CREATE INDEX idx_leave_status      ON leave_requests(status, from_date);
CREATE INDEX idx_leave_employee    ON leave_requests(employee_id, from_date);
CREATE INDEX idx_announcements_new ON announcements(created_at);
-- (orders.ad_campaign_id already has an index from its foreign key)
