-- 17.8: the admins' page of the subscriptions and the payments. The payments the gateway told of, one row for each event that is a payment's, written by
-- the handler of the events; and the permission `billing.view` in the super-admin role (record 0005: a migration that adds a permission adds it to that
-- role too), and in no other role.
-- The rows are filled from the events already stored, with no amount and no reason: the stored event is in the service's words, and what the gateway
-- charged is in the body as it came, which only the adapter reads. Production holds no event before `0.3.0`, since buying is closed.
-- To go back: `DROP TABLE billing_payments`. The permission stays in the role, where an older build drops the name it does not know.

CREATE TABLE "billing_payments" (
    "id" UUID NOT NULL,
    "gateway" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "gateway_subscription_id" TEXT NOT NULL,
    "user_id" UUID,
    "mode" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "reason" TEXT,
    "transaction_id" TEXT,
    "amount_cents" INTEGER,
    "currency" TEXT,
    "plan_id" TEXT,
    "period" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "billing_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "billing_payments_mode_check" CHECK ("mode" IN ('test', 'live')),
    CONSTRAINT "billing_payments_result_check" CHECK ("result" IN ('paid', 'failed', 'refunded', 'disputed')),
    CONSTRAINT "billing_payments_reason_check" CHECK ("reason" IS NULL OR "reason" IN ('first', 'renewal', 'difference')),
    CONSTRAINT "billing_payments_period_check" CHECK ("period" IS NULL OR "period" IN ('month', 'year'))
);

CREATE UNIQUE INDEX "billing_payments_gateway_event_id_key" ON "billing_payments"("gateway", "event_id");

-- A payment is counted once: the events of one payment (its checkout and its subscription) name one transaction, each result of it once
CREATE UNIQUE INDEX "billing_payments_transaction_key" ON "billing_payments"("gateway", "result", "transaction_id") WHERE "transaction_id" IS NOT NULL;

CREATE INDEX "billing_payments_mode_occurred_at_id_idx" ON "billing_payments"("mode", "occurred_at" DESC, "id" DESC);

CREATE INDEX "billing_payments_user_id_idx" ON "billing_payments"("user_id");

ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "billing_payments" ("id", "gateway", "event_id", "gateway_subscription_id", "user_id", "mode", "result", "plan_id", "period", "occurred_at")
SELECT gen_random_uuid(), e."gateway", e."id", e."event" -> 'subscription' ->> 'subscriptionId', s."user_id", e."mode",
       CASE e."kind" WHEN 'paid' THEN 'paid' WHEN 'paymentFailed' THEN 'failed' WHEN 'refunded' THEN 'refunded' ELSE 'disputed' END,
       s."plan_id", s."period", e."occurred_at"
FROM "billing_events" e
JOIN "subscriptions" s
  ON s."gateway" = e."gateway" AND s."gateway_subscription_id" = e."event" -> 'subscription' ->> 'subscriptionId'
WHERE e."kind" IN ('paid', 'paymentFailed', 'refunded', 'disputed')
  AND e."handled_at" IS NOT NULL
  AND e."outcome" = 'applied';

-- After the last permission of the payments that the catalog lists before it (the test payments', else the promo codes', else the switch of buying's)
UPDATE "roles"
SET "permissions" = "permissions"[1:COALESCE(array_position("permissions", 'billing.test'), array_position("permissions", 'promos.manage'), array_position("permissions", 'buying.manage'))]
    || ARRAY['billing.view']
    || "permissions"[COALESCE(array_position("permissions", 'billing.test'), array_position("permissions", 'promos.manage'), array_position("permissions", 'buying.manage')) + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['billing.view'])
  AND 'buying.manage' = ANY ("permissions");
