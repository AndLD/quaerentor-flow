-- I-253: the switches of the emails (to every user, to one person), the price and the warning of the month's count, the count of the emails by day, the choice
-- of a sending's box "Also by email" kept with a maintenance and with a legal version, and the permission `emails.manage` in the super-admin role (record
-- 0005: a migration that adds a permission adds it to that role too), and in no other role. With no row of the settings the emails to every user are off and
-- those to one person on. The count has no person in it: sums by day, provider and kind, which no clean-up of the log and no erasure of an account lowers.
-- Going back to 0.3.0 leaves the tables and the columns unread, and the permission in the role, where nothing reads it (0.3.0 drops the permission names it does not know).
-- To drop them: `DROP TABLE email_settings; DROP TABLE email_counts; ALTER TABLE site_maintenance DROP COLUMN email_choice; ALTER TABLE legal_versions DROP COLUMN email_choice`.

CREATE TABLE "email_settings" (
    "id" INTEGER NOT NULL,
    "everyone_on" BOOLEAN NOT NULL DEFAULT false,
    "one_on" BOOLEAN NOT NULL DEFAULT true,
    "price_per_1000_e4" INTEGER NOT NULL DEFAULT 1000,
    "warn_at" INTEGER NOT NULL DEFAULT 3000,
    "codes_by_ses" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "email_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "email_counts" (
    "day" DATE NOT NULL,
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "bounced" INTEGER NOT NULL DEFAULT 0,
    "complained" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "email_counts_pkey" PRIMARY KEY ("day", "provider", "kind")
);

CREATE INDEX "email_counts_provider_day_idx" ON "email_counts"("provider", "day");

ALTER TABLE "site_maintenance" ADD COLUMN "email_choice" BOOLEAN;

ALTER TABLE "legal_versions" ADD COLUMN "email_choice" BOOLEAN;

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'emails.view')]
    || ARRAY['emails.manage']
    || "permissions"[array_position("permissions", 'emails.view') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['emails.manage'])
  AND 'emails.view' = ANY ("permissions");
