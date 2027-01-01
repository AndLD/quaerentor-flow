-- 17.3: the subscriptions taken through the payment gateway, its events, the checkouts and the switch of buying, with the permission
-- `buying.manage` in the super-admin role (record 0005: a migration that adds a permission adds it to that role too), and in no other role.
-- No row of `buying_switch` is the switch closed, as it is before an admin sets it: buying stays closed at the release.
-- Four new tables that no earlier version reads: going back to 0.2.17 leaves them unread, and a user's `plan` column keeps what they held.
-- To go back: `DROP TABLE buying_switch; DROP TABLE subscriptions; DROP TABLE billing_events; DROP TABLE billing_checkouts;`.

CREATE TABLE "billing_checkouts" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "price_id" UUID NOT NULL,
    "gateway" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "billing_checkouts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "billing_checkouts_mode_check" CHECK ("mode" IN ('test', 'live'))
);

CREATE TABLE "billing_events" (
    "gateway" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "gateway_kind" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "event" JSONB NOT NULL,
    "raw_body" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "handled_at" TIMESTAMPTZ(3),
    "outcome" TEXT,

    CONSTRAINT "billing_events_pkey" PRIMARY KEY ("gateway","id"),
    CONSTRAINT "billing_events_mode_check" CHECK ("mode" IN ('test', 'live'))
);

CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "gateway" TEXT NOT NULL,
    "gateway_subscription_id" TEXT NOT NULL,
    "gateway_customer_id" TEXT,
    "mode" TEXT NOT NULL,
    "price_id" UUID NOT NULL,
    "plan_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "period_end" TIMESTAMPTZ(3),
    "next_price_id" UUID,
    "last_event_at" TIMESTAMPTZ(3) NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "end_reason" TEXT,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscriptions_mode_check" CHECK ("mode" IN ('test', 'live')),
    CONSTRAINT "subscriptions_period_check" CHECK ("period" IN ('month', 'year')),
    CONSTRAINT "subscriptions_state_check" CHECK ("state" IN ('active', 'pastDue', 'ending', 'ended'))
);

CREATE TABLE "buying_switch" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "position" TEXT NOT NULL,
    "tag_id" UUID,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "changed_by" UUID,

    CONSTRAINT "buying_switch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "buying_switch_one_row" CHECK ("id" = 1),
    CONSTRAINT "buying_switch_position_check" CHECK ("position" IN ('closed', 'tagged', 'everyone'))
);

CREATE INDEX "billing_checkouts_user_id_idx" ON "billing_checkouts"("user_id");

CREATE INDEX "billing_events_received_at_idx" ON "billing_events"("received_at");

CREATE UNIQUE INDEX "subscriptions_gateway_gateway_subscription_id_key" ON "subscriptions"("gateway", "gateway_subscription_id");

CREATE INDEX "subscriptions_user_id_state_idx" ON "subscriptions"("user_id", "state");

ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_price_id_fkey" FOREIGN KEY ("price_id") REFERENCES "plan_prices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_price_id_fkey" FOREIGN KEY ("price_id") REFERENCES "plan_prices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_next_price_id_fkey" FOREIGN KEY ("next_price_id") REFERENCES "plan_prices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "buying_switch" ADD CONSTRAINT "buying_switch_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "user_tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "buying_switch" ADD CONSTRAINT "buying_switch_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'plans.manage')]
    || ARRAY['buying.manage']
    || "permissions"[array_position("permissions", 'plans.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['buying.manage'])
  AND 'plans.manage' = ANY ("permissions");
