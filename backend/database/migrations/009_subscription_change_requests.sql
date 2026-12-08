-- Organisation plan-change requests. Paid upgrades remain pending until payment verification.
CREATE TABLE IF NOT EXISTS subscription_change_requests (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  subscription_id CHAR(36) NOT NULL,
  current_plan_id CHAR(36) NULL,
  requested_plan_id CHAR(36) NOT NULL,
  current_billing_interval ENUM('monthly','annual','trial') NOT NULL,
  requested_billing_interval ENUM('monthly','annual') NOT NULL,
  change_type ENUM('upgrade','downgrade') NOT NULL,
  status ENUM('pending_payment','scheduled','cancelled','completed','failed') NOT NULL,
  effective_at DATETIME NULL,
  requested_by CHAR(36) NULL,
  notes VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sub_change_tenant_status (tenant_id,status),
  INDEX idx_sub_change_effective (status,effective_at),
  CONSTRAINT fk_sub_change_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_sub_change_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(id),
  CONSTRAINT fk_sub_change_current_plan FOREIGN KEY (current_plan_id) REFERENCES subscription_plans(id),
  CONSTRAINT fk_sub_change_requested_plan FOREIGN KEY (requested_plan_id) REFERENCES subscription_plans(id),
  CONSTRAINT fk_sub_change_user FOREIGN KEY (requested_by) REFERENCES users(id)
) ENGINE=InnoDB;
