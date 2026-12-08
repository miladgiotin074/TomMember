-- Cross-tenant foreign keys and checks that Prisma does not express.
-- Applied at the end of the initial migration.

CREATE UNIQUE INDEX telegram_sessions_fingerprint_active_key
  ON telegram_sessions (tenant_id, fingerprint)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX suppression_phone_hash_key
  ON suppression_entries (tenant_id, phone_hash)
  WHERE phone_hash IS NOT NULL;

CREATE UNIQUE INDEX suppression_telegram_user_key
  ON suppression_entries (tenant_id, telegram_user_id)
  WHERE telegram_user_id IS NOT NULL;

CREATE UNIQUE INDEX proxy_configs_one_active_key
  ON proxy_configs (tenant_id)
  WHERE is_active = true;

CREATE UNIQUE INDEX roles_platform_code_key
  ON roles (code)
  WHERE tenant_id IS NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX roles_tenant_code_key
  ON roles (tenant_id, code)
  WHERE tenant_id IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX system_settings_platform_key
  ON system_settings (key)
  WHERE tenant_id IS NULL;

CREATE UNIQUE INDEX system_settings_tenant_key
  ON system_settings (tenant_id, key)
  WHERE tenant_id IS NOT NULL;

CREATE INDEX outbox_unpublished_idx
  ON outbox (created_at)
  WHERE published_at IS NULL;

CREATE INDEX idempotency_records_expires_idx
  ON idempotency_records (expires_at);

ALTER TABLE customers
  ADD CONSTRAINT customers_user_same_tenant
  FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id);

ALTER TABLE wallets
  ADD CONSTRAINT wallets_customer_same_tenant
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id);

ALTER TABLE orders
  ADD CONSTRAINT orders_customer_same_tenant
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id);

ALTER TABLE orders
  ADD CONSTRAINT orders_service_same_tenant
  FOREIGN KEY (tenant_id, service_id) REFERENCES services (tenant_id, id);

ALTER TABLE order_items
  ADD CONSTRAINT order_items_same_tenant
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id);

ALTER TABLE telegram_sessions
  ADD CONSTRAINT telegram_sessions_group_same_tenant
  FOREIGN KEY (tenant_id, group_id) REFERENCES session_groups (tenant_id, id);

ALTER TABLE ledger_transactions
  ADD CONSTRAINT ledger_transactions_wallet_same_tenant
  FOREIGN KEY (tenant_id, wallet_id) REFERENCES wallets (tenant_id, id);

ALTER TABLE payment_requests
  ADD CONSTRAINT payment_requests_customer_same_tenant
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id);

ALTER TABLE payment_requests
  ADD CONSTRAINT payment_requests_wallet_same_tenant
  FOREIGN KEY (tenant_id, wallet_id) REFERENCES wallets (tenant_id, id);

ALTER TABLE tickets
  ADD CONSTRAINT tickets_customer_same_tenant
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id);

ALTER TABLE notifications
  ADD CONSTRAINT notifications_user_same_tenant
  FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id);

ALTER TABLE wallets
  ADD CONSTRAINT wallets_available_nonnegative CHECK (available_amount >= 0),
  ADD CONSTRAINT wallets_reserved_nonnegative CHECK (reserved_amount >= 0);

ALTER TABLE ledger_transactions
  ADD CONSTRAINT ledger_transactions_amount_positive CHECK (amount > 0);

ALTER TABLE ledger_postings
  ADD CONSTRAINT ledger_postings_amount_positive CHECK (amount > 0);

ALTER TABLE orders
  ADD CONSTRAINT orders_amounts_nonnegative CHECK (
    unit_price >= 0
    AND total_price >= 0
    AND reserved_amount >= 0
    AND captured_amount >= 0
    AND released_amount >= 0
  );

ALTER TABLE orders
  ADD CONSTRAINT orders_status_known CHECK (
    status IN (
      'pending',
      'queued',
      'processing',
      'paused',
      'completed',
      'partially_completed',
      'failed',
      'cancelled'
    )
  );

ALTER TABLE orders
  ADD CONSTRAINT orders_settlement_known CHECK (
    settlement_status IN (
      'reserved',
      'captured',
      'released',
      'partially_captured',
      'refunded'
    )
  );

ALTER TABLE services
  ADD CONSTRAINT services_quantity_bounds CHECK (
    min_quantity >= 1
    AND max_quantity >= min_quantity
    AND unit_price >= 0
  );

ALTER TABLE suppression_entries
  ADD CONSTRAINT suppression_identity_present CHECK (
    phone_hash IS NOT NULL OR telegram_user_id IS NOT NULL
  );
