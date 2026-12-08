CREATE TABLE IF NOT EXISTS telegram_host_links (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  telegram_chat_id VARCHAR(64) NOT NULL,
  telegram_user_id VARCHAR(64) NOT NULL,
  telegram_username VARCHAR(64) NULL,
  linked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_telegram_host_tenant_user (tenant_id, user_id),
  UNIQUE KEY uq_telegram_host_chat (telegram_chat_id),
  CONSTRAINT fk_telegram_host_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_telegram_host_membership FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_memberships(tenant_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS telegram_link_tokens (
  id CHAR(36) PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_telegram_link_user (tenant_id, user_id, used_at),
  CONSTRAINT fk_telegram_link_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT fk_telegram_link_membership FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_memberships(tenant_id, user_id)
) ENGINE=InnoDB;
