CREATE TABLE IF NOT EXISTS visitor_profiles (
  id CHAR(36) PRIMARY KEY, tenant_id CHAR(36) NOT NULL, full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(30) NOT NULL, email VARCHAR(190) NULL, address VARCHAR(255) NULL,
  identification_type VARCHAR(60) NULL, identification_number_encrypted TEXT NULL,
  photo_storage_key VARCHAR(255) NULL,
  verification_status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  verified_by CHAR(36) NULL, verified_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_visitor_profile_tenant_phone (tenant_id, phone),
  UNIQUE KEY uq_visitor_profile_tenant_id (tenant_id, id),
  INDEX idx_visitor_profile_tenant_name (tenant_id, full_name),
  CONSTRAINT fk_visitor_profile_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_visitor_profile_verifier FOREIGN KEY (tenant_id, verified_by) REFERENCES tenant_memberships(tenant_id, user_id)
) ENGINE=InnoDB;

ALTER TABLE visitor_applications
  ADD COLUMN visitor_profile_id CHAR(36) NULL AFTER invitation_id,
  ADD INDEX idx_application_tenant_profile (tenant_id, visitor_profile_id),
  ADD CONSTRAINT fk_application_visitor_profile
    FOREIGN KEY (tenant_id, visitor_profile_id) REFERENCES visitor_profiles(tenant_id, id);
