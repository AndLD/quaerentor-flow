-- 17.5: the promo codes and their uses, with the permission `promos.manage` in the super-admin role (record 0005: a migration that adds a permission
-- adds it to that role too), and in no other role.
-- Two new tables that no earlier version reads: going back to 0.2.17 leaves them unread.
-- To go back: `DROP TABLE promo_uses; DROP TABLE promo_codes;`.

CREATE TABLE "promo_codes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "span" TEXT NOT NULL,
    "payments" INTEGER,
    "expires_at" TIMESTAMPTZ(3),
    "max_uses" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "promo_codes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_codes_kind_check" CHECK ("kind" IN ('percent', 'amount', 'months')),
    CONSTRAINT "promo_codes_span_check" CHECK ("span" IN ('first', 'payments', 'forever')),
    CONSTRAINT "promo_codes_value_check" CHECK ("value" >= 1),
    CONSTRAINT "promo_codes_percent_check" CHECK ("kind" <> 'percent' OR "value" <= 100),
    CONSTRAINT "promo_codes_payments_check" CHECK (("span" = 'payments') = ("payments" IS NOT NULL)),
    CONSTRAINT "promo_codes_max_uses_check" CHECK ("max_uses" IS NULL OR "max_uses" >= 1)
);

CREATE TABLE "promo_uses" (
    "id" UUID NOT NULL,
    "code_id" UUID NOT NULL,
    "user_id" UUID,
    "state" TEXT NOT NULL,
    "reserved_until" TIMESTAMPTZ(3) NOT NULL,
    "subscription_id" UUID,
    "mode" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),

    CONSTRAINT "promo_uses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_uses_state_check" CHECK ("state" IN ('reserved', 'used')),
    CONSTRAINT "promo_uses_mode_check" CHECK ("mode" IS NULL OR "mode" IN ('test', 'live')),
    CONSTRAINT "promo_uses_used_check" CHECK ("state" <> 'used' OR ("mode" IS NOT NULL AND "used_at" IS NOT NULL))
);

CREATE UNIQUE INDEX "promo_codes_code_key" ON "promo_codes"("code");

CREATE INDEX "promo_uses_code_id_state_idx" ON "promo_uses"("code_id", "state");

CREATE INDEX "promo_uses_user_id_idx" ON "promo_uses"("user_id");

CREATE INDEX "promo_uses_subscription_id_idx" ON "promo_uses"("subscription_id");

ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "promo_uses" ADD CONSTRAINT "promo_uses_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "promo_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "promo_uses" ADD CONSTRAINT "promo_uses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'buying.manage')]
    || ARRAY['promos.manage']
    || "permissions"[array_position("permissions", 'buying.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['promos.manage'])
  AND 'buying.manage' = ANY ("permissions");
