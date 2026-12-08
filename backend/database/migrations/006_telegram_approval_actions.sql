CREATE TABLE IF NOT EXISTS telegram_approval_actions (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  application_id CHAR(36) NOT NULL,
  host_user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_telegram_approval_application (tenant_id, application_id, used_at),
  CONSTRAINT fk_telegram_approval_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_telegram_approval_application FOREIGN KEY (application_id) REFERENCES visitor_applications(id),
  CONSTRAINT fk_telegram_approval_host FOREIGN KEY (host_user_id) REFERENCES users(id)
) ENGINE=InnoDB;
