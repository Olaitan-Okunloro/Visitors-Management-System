CREATE TABLE IF NOT EXISTS tenants (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,
  type ENUM('estate','company') NOT NULL,
  status ENUM('trial','active','suspended','offboarded') NOT NULL DEFAULT 'trial',
  max_vehicles_per_visit INT UNSIGNED NOT NULL DEFAULT 1,
  timezone VARCHAR(80) NOT NULL DEFAULT 'Africa/Lagos',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  full_name VARCHAR(160) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  phone VARCHAR(30) NULL,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('active','inactive','locked') NOT NULL DEFAULT 'active',
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_phone (phone)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS departments (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_department_tenant_name (tenant_id, name),
  UNIQUE KEY uq_department_tenant_id (tenant_id, id),
  CONSTRAINT fk_departments_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS households (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  label VARCHAR(120) NOT NULL,
  block_name VARCHAR(80) NULL,
  unit_number VARCHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_household_tenant_unit (tenant_id, block_name, unit_number),
  UNIQUE KEY uq_household_tenant_id (tenant_id, id),
  CONSTRAINT fk_households_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role ENUM('tenant_admin','resident','employee','receptionist','security') NOT NULL,
  household_id CHAR(36) NULL,
  department_id CHAR(36) NULL,
  status ENUM('active','invited','suspended') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tenant_user (tenant_id, user_id),
  INDEX idx_membership_role (tenant_id, role, status),
  CONSTRAINT fk_memberships_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_memberships_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_memberships_household FOREIGN KEY (tenant_id, household_id) REFERENCES households(tenant_id, id),
  CONSTRAINT fk_memberships_department FOREIGN KEY (tenant_id, department_id) REFERENCES departments(tenant_id, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_points (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  point_type ENUM('main_gate','side_gate','reception','other') NOT NULL DEFAULT 'main_gate',
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_access_point_name (tenant_id, name),
  UNIQUE KEY uq_access_point_tenant_id (tenant_id, id),
  CONSTRAINT fk_access_points_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS invitations (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  host_user_id CHAR(36) NOT NULL,
  reference VARCHAR(40) NOT NULL UNIQUE,
  visitor_name VARCHAR(150) NOT NULL,
  visitor_phone VARCHAR(30) NOT NULL,
  visitor_email VARCHAR(190) NULL,
  purpose VARCHAR(500) NOT NULL,
  expected_arrival DATETIME NOT NULL,
  destination VARCHAR(200) NULL,
  vehicle_plate VARCHAR(30) NULL,
  vehicle_make VARCHAR(80) NULL,
  vehicle_model VARCHAR(80) NULL,
  vehicle_colour VARCHAR(50) NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  status ENUM('sent','registered','expired','cancelled') NOT NULL DEFAULT 'sent',
  registration_completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_invitation_tenant_host (tenant_id, host_user_id, status),
  UNIQUE KEY uq_invitation_tenant_id (tenant_id, id),
  CONSTRAINT fk_invitations_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_invitations_host_membership FOREIGN KEY (tenant_id, host_user_id) REFERENCES tenant_memberships(tenant_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS visitor_applications (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  invitation_id CHAR(36) NOT NULL UNIQUE,
  host_user_id CHAR(36) NOT NULL,
  reference VARCHAR(40) NOT NULL UNIQUE,
  visitor_name VARCHAR(150) NOT NULL,
  visitor_phone VARCHAR(30) NOT NULL,
  visitor_email VARCHAR(190) NULL,
  visitor_photo_url VARCHAR(500) NULL,
  purpose VARCHAR(500) NOT NULL,
  destination VARCHAR(200) NULL,
  expected_arrival DATETIME NOT NULL,
  approval_status ENUM('pending','approved','rejected','more_info') NOT NULL DEFAULT 'pending',
  decision_reason VARCHAR(500) NULL,
  decided_by CHAR(36) NULL,
  decided_at DATETIME NULL,
  visit_status ENUM('not_arrived','checked_in','checked_out') NOT NULL DEFAULT 'not_arrived',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_app_tenant_status (tenant_id, approval_status, visit_status),
  INDEX idx_app_host (tenant_id, host_user_id, created_at),
  INDEX idx_app_phone_reference (visitor_phone, reference),
  UNIQUE KEY uq_application_tenant_id (tenant_id, id),
  CONSTRAINT fk_app_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_app_invitation FOREIGN KEY (tenant_id, invitation_id) REFERENCES invitations(tenant_id, id),
  CONSTRAINT fk_app_host_membership FOREIGN KEY (tenant_id, host_user_id) REFERENCES tenant_memberships(tenant_id, user_id),
  CONSTRAINT fk_app_decider_membership FOREIGN KEY (tenant_id, decided_by) REFERENCES tenant_memberships(tenant_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS visitor_vehicles (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  application_id CHAR(36) NOT NULL,
  plate VARCHAR(30) NOT NULL,
  make VARCHAR(80) NULL,
  model VARCHAR(80) NULL,
  colour VARCHAR(50) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_vehicle_tenant_plate (tenant_id, plate),
  CONSTRAINT fk_vehicles_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_vehicles_application FOREIGN KEY (tenant_id, application_id) REFERENCES visitor_applications(tenant_id, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_passes (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  application_id CHAR(36) NOT NULL,
  qr_token_hash CHAR(64) NOT NULL UNIQUE,
  pin_hash VARCHAR(255) NOT NULL,
  pin_lookup_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pass_tenant_application (tenant_id, application_id),
  INDEX idx_pass_tenant_pin (tenant_id, pin_lookup_hash),
  CONSTRAINT fk_pass_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_pass_application FOREIGN KEY (tenant_id, application_id) REFERENCES visitor_applications(tenant_id, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS visit_events (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  application_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) NOT NULL,
  access_point_id CHAR(36) NULL,
  event_type ENUM('check_in','check_out') NOT NULL,
  verification_method ENUM('qr','pin','manual') NOT NULL,
  event_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_visit_event_tenant_time (tenant_id, event_at),
  INDEX idx_visit_event_application (application_id, event_at),
  CONSTRAINT fk_visit_events_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_visit_events_application FOREIGN KEY (tenant_id, application_id) REFERENCES visitor_applications(tenant_id, id),
  CONSTRAINT fk_visit_events_actor_membership FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships(tenant_id, user_id),
  CONSTRAINT fk_visit_events_access_point FOREIGN KEY (tenant_id, access_point_id) REFERENCES access_points(tenant_id, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  action VARCHAR(120) NOT NULL,
  metadata_json JSON NULL,
  ip_address VARCHAR(45) NULL,
  user_agent VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_tenant_time (tenant_id, created_at),
  INDEX idx_audit_entity (entity_type, entity_id),
  CONSTRAINT fk_audit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_audit_actor_membership FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships(tenant_id, user_id)
) ENGINE=InnoDB;
