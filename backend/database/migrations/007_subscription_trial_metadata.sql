-- Keep workspace access (tenants.status) separate from subscription lifecycle.
ALTER TABLE tenants
  ADD COLUMN subscription_status ENUM('trial','active','expired','cancelled') NOT NULL DEFAULT 'trial' AFTER status,
  ADD COLUMN trial_started_at DATETIME NULL AFTER subscription_status,
  ADD COLUMN trial_ends_at DATETIME NULL AFTER trial_started_at,
  ADD COLUMN trial_duration_days INT UNSIGNED NULL AFTER trial_ends_at,
  ADD COLUMN subscription_updated_at DATETIME NULL AFTER trial_duration_days;

UPDATE tenants
SET subscription_status = CASE WHEN status = 'active' THEN 'active' ELSE 'trial' END,
    trial_started_at = CASE WHEN status = 'trial' THEN created_at ELSE NULL END,
    subscription_updated_at = UTC_TIMESTAMP();
