-- Organisation cancellation requests reviewed by Super Admin.
CREATE TABLE IF NOT EXISTS subscription_cancellation_requests (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  subscription_id CHAR(36) NOT NULL,
  requested_by CHAR(36) NULL,
  reviewed_by CHAR(36) NULL,
  status ENUM('pending','approved','rejected','withdrawn','completed') NOT NULL DEFAULT 'pending',
  reason VARCHAR(500) NULL,
  review_notes VARCHAR(500) NULL,
  effective_at DATETIME NULL,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cancel_requests_tenant_status (tenant_id,status),
  INDEX idx_cancel_requests_status_effective (status,effective_at),
  CONSTRAINT fk_cancel_request_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_cancel_request_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(id),
  CONSTRAINT fk_cancel_request_user FOREIGN KEY (requested_by) REFERENCES users(id),
  CONSTRAINT fk_cancel_request_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- Retire any organisation-initiated downgrade requests under the new policy.
UPDATE subscription_change_requests
SET status='cancelled',notes='Cancelled automatically: self-service downgrades are no longer permitted.'
WHERE change_type='downgrade' AND status IN ('pending_payment','scheduled');
