-- Subscription foundation. Existing workspace access remains in tenants.status.
CREATE TABLE IF NOT EXISTS subscription_plans (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  description TEXT NULL,
  monthly_price BIGINT UNSIGNED NOT NULL DEFAULT 0,
  annual_price BIGINT UNSIGNED NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  max_users INT UNSIGNED NULL,
  max_branches INT UNSIGNED NULL,
  features JSON NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_subscription_plans_active (is_active, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscriptions (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  plan_id CHAR(36) NULL,
  billing_interval ENUM('monthly','annual','trial') NOT NULL DEFAULT 'trial',
  status ENUM('trial','active','expired','cancelled') NOT NULL DEFAULT 'trial',
  trial_starts_at DATETIME NULL,
  trial_ends_at DATETIME NULL,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  amount BIGINT UNSIGNED NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  cancelled_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_subscriptions_tenant_status (tenant_id,status),
  INDEX idx_subscriptions_ends (status,ends_at),
  CONSTRAINT fk_subscriptions_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_subscriptions_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscription_payments (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  subscription_id CHAR(36) NOT NULL,
  reference VARCHAR(100) NOT NULL UNIQUE,
  provider VARCHAR(30) NOT NULL DEFAULT 'paystack',
  amount BIGINT UNSIGNED NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  status ENUM('pending','successful','failed','abandoned') NOT NULL DEFAULT 'pending',
  paid_at DATETIME NULL,
  provider_reference VARCHAR(150) NULL,
  metadata JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_subscription_payments_tenant_date (tenant_id,created_at),
  INDEX idx_subscription_payments_subscription (subscription_id),
  CONSTRAINT fk_subscription_payments_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_subscription_payments_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscription_history (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  subscription_id CHAR(36) NULL,
  actor_user_id CHAR(36) NULL,
  action VARCHAR(100) NOT NULL,
  previous_value JSON NULL,
  new_value JSON NULL,
  notes VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_subscription_history_tenant_date (tenant_id,created_at),
  CONSTRAINT fk_subscription_history_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_subscription_history_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(id),
  CONSTRAINT fk_subscription_history_actor FOREIGN KEY (actor_user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id CHAR(36) PRIMARY KEY,
  event_id VARCHAR(150) NOT NULL UNIQUE,
  event_type VARCHAR(100) NOT NULL,
  reference VARCHAR(100) NULL,
  processing_status ENUM('received','processed','failed') NOT NULL DEFAULT 'received',
  payload JSON NOT NULL,
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_payment_webhook_reference (reference)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tenant_billing_profiles (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL UNIQUE,
  billing_contact_name VARCHAR(160) NULL,
  billing_email VARCHAR(190) NULL,
  billing_phone VARCHAR(30) NULL,
  billing_address VARCHAR(500) NULL,
  company_registration_number VARCHAR(100) NULL,
  tax_identification_number VARCHAR(100) NULL,
  email_payment_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tenant_billing_profile_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id)
) ENGINE=InnoDB;

-- Backfill one current trial/active record per existing organisation without resetting trial dates.
INSERT INTO subscriptions
  (id,tenant_id,plan_id,billing_interval,status,trial_starts_at,trial_ends_at,starts_at,ends_at,amount,currency,created_at)
SELECT UUID(),t.id,NULL,
       CASE WHEN t.subscription_status='trial' THEN 'trial' ELSE 'monthly' END,
       t.subscription_status,t.trial_started_at,COALESCE(t.trial_ends_at,CASE WHEN t.subscription_status='trial' THEN DATE_ADD(COALESCE(t.trial_started_at,t.created_at),INTERVAL 30 DAY) ELSE NULL END),
       CASE WHEN t.subscription_status='active' THEN t.created_at ELSE NULL END,
       NULL,0,'NGN',UTC_TIMESTAMP()
FROM tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM subscriptions s
  WHERE s.tenant_id=t.id AND s.status IN ('trial','active')
);
