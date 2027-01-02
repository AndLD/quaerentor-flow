-- 17.2: the catalog of the plans and their prices. Two new tables that no earlier version reads: 0.2.17 ignores them and keeps its code's plan (Free),
-- and a user's `plan` column is unchanged. The migration adds the three plans of the specification (Free, Plus, Pro) and the prices of Plus ($3 a
-- month, $18 a year) and Pro ($7, $42); the limits of Plus and Pro are the code's until an admin sets others.
-- To go back: `DROP TABLE plan_prices; DROP TABLE plans;`.

CREATE TABLE "plans" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "plan_prices" (
    "id" UUID NOT NULL,
    "plan_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "gateway" TEXT,
    "gateway_price_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "retired_at" TIMESTAMPTZ(3),

    CONSTRAINT "plan_prices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "plan_prices_plan_id_period_idx" ON "plan_prices"("plan_id", "period");

-- Exactly one current price of a period: a second one that is not retired is refused by the store, whatever a writer does
CREATE UNIQUE INDEX "plan_prices_current_key" ON "plan_prices"("plan_id", "period") WHERE "retired_at" IS NULL;

ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_period_check" CHECK ("period" IN ('month', 'year'));
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_amount_check" CHECK ("amount_cents" > 0);
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "plans" ("id", "name", "position", "visible", "updated_at") VALUES
    ('free', 'Free', 1, true, now()),
    ('plus', 'Plus', 2, true, now()),
    ('pro', 'Pro', 3, true, now());

INSERT INTO "plan_prices" ("id", "plan_id", "period", "amount_cents", "currency", "created_at") VALUES
    (gen_random_uuid(), 'plus', 'month', 300, 'USD', now()),
    (gen_random_uuid(), 'plus', 'year', 1800, 'USD', now()),
    (gen_random_uuid(), 'pro', 'month', 700, 'USD', now()),
    (gen_random_uuid(), 'pro', 'year', 4200, 'USD', now());
