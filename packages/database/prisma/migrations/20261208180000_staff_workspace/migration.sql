-- Staff workspace
--
-- Staff sign in to the system tenant, but customers, orders and wallets live in
-- the operator tenant. Earlier versions wrote the services, Telegram sessions
-- and proxies that staff created into the system tenant, where customers never
-- saw them. Staff now work inside the operator tenant, so move those rows there.
--
-- The tenant slugs below are the defaults ("system" and "operator"). A
-- deployment that overrides OPERATOR_TENANT_SLUG or SYSTEM_TENANT_SLUG must run
-- the same statements with its own slugs. When either tenant does not exist yet
-- (a fresh database), the block does nothing.

DO $$
DECLARE
  system_id uuid;
  operator_id uuid;
BEGIN
  SELECT id INTO system_id FROM tenants WHERE slug = 'system';
  SELECT id INTO operator_id FROM tenants WHERE slug = 'operator';
  IF system_id IS NULL OR operator_id IS NULL THEN
    RETURN;
  END IF;

  -- Services. A code that the operator catalog already uses gets a suffix, and
  -- a service that already has orders in the system tenant stays where it is.
  UPDATE services s
     SET code = left(s.code, 55) || '-' || left(s.id::text, 8)
   WHERE s.tenant_id = system_id
     AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.service_id = s.id)
     AND EXISTS (
       SELECT 1 FROM services other WHERE other.tenant_id = operator_id AND other.code = s.code
     );

  UPDATE services s
     SET tenant_id = operator_id
   WHERE s.tenant_id = system_id
     AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.service_id = s.id);

  UPDATE service_price_history h
     SET tenant_id = operator_id
    FROM services s
   WHERE h.service_id = s.id
     AND h.tenant_id = system_id
     AND s.tenant_id = operator_id;

  -- Session groups and Telegram sessions. Group links are detached while both
  -- sides move, because the same-tenant foreign key checks each statement.
  CREATE TEMP TABLE staff_workspace_session_groups ON COMMIT DROP AS
    SELECT id, group_id FROM telegram_sessions WHERE tenant_id = system_id AND group_id IS NOT NULL;

  UPDATE telegram_sessions SET group_id = NULL WHERE tenant_id = system_id AND group_id IS NOT NULL;

  UPDATE session_groups g
     SET name = left(g.name, 110) || '-' || left(g.id::text, 8)
   WHERE g.tenant_id = system_id
     AND EXISTS (
       SELECT 1 FROM session_groups other WHERE other.tenant_id = operator_id AND other.name = g.name
     );

  UPDATE session_groups SET tenant_id = operator_id WHERE tenant_id = system_id;

  -- The same session imported in both tenants: keep the operator copy.
  UPDATE telegram_sessions s
     SET deleted_at = now()
   WHERE s.tenant_id = system_id
     AND s.deleted_at IS NULL
     AND EXISTS (
       SELECT 1 FROM telegram_sessions other
        WHERE other.tenant_id = operator_id
          AND other.deleted_at IS NULL
          AND other.fingerprint = s.fingerprint
     );

  UPDATE telegram_sessions SET tenant_id = operator_id WHERE tenant_id = system_id;

  UPDATE telegram_sessions s
     SET group_id = moved.group_id
    FROM staff_workspace_session_groups moved
   WHERE s.id = moved.id;

  UPDATE telegram_session_events SET tenant_id = operator_id WHERE tenant_id = system_id;

  -- Proxies. Only one proxy may be active per tenant.
  UPDATE proxy_configs
     SET is_active = false
   WHERE tenant_id = system_id
     AND is_active
     AND EXISTS (SELECT 1 FROM proxy_configs other WHERE other.tenant_id = operator_id AND other.is_active);

  UPDATE proxy_configs SET tenant_id = operator_id WHERE tenant_id = system_id;
END
$$;

-- CreateIndex
CREATE INDEX "customers_list_idx" ON "customers"("tenant_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "orders_tenant_time_idx" ON "orders"("tenant_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "ledger_transactions_tenant_type_time_idx" ON "ledger_transactions"("tenant_id", "type", "created_at");

-- CreateIndex
CREATE INDEX "payment_requests_tenant_time_idx" ON "payment_requests"("tenant_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "payment_requests_customer_time_idx" ON "payment_requests"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "tickets_list_idx" ON "tickets"("tenant_id", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "tickets_customer_time_idx" ON "tickets"("customer_id", "updated_at" DESC);

-- Unread notifications are counted on every pulse.
CREATE INDEX notifications_unread_idx
  ON notifications (user_id)
  WHERE read_at IS NULL;
