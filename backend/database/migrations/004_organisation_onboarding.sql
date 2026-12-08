CREATE TABLE IF NOT EXISTS organisation_applications (
  id CHAR(36) PRIMARY KEY,
  organisation_name VARCHAR(160) NOT NULL,
  organisation_type ENUM('estate','company') NOT NULL,
  contact_name VARCHAR(160) NOT NULL,
  contact_email VARCHAR(190) NOT NULL,
  contact_phone VARCHAR(30) NOT NULL,
  proposed_slug VARCHAR(100) NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  decision_reason VARCHAR(500) NULL,
  tenant_id CHAR(36) NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME NULL,
  reviewed_by CHAR(36) NULL,
  INDEX idx_org_app_status_date (status, submitted_at),
  INDEX idx_org_app_email (contact_email),
  CONSTRAINT fk_org_app_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id CHAR(36) PRIMARY KEY,
  actor_user_id CHAR(36) NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  action VARCHAR(120) NOT NULL,
  metadata_json JSON NULL,
  ip_address VARCHAR(45) NULL,
  user_agent VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_platform_audit_time (created_at),
  INDEX idx_platform_audit_entity (entity_type, entity_id)
) ENGINE=InnoDB;
