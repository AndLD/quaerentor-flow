-- 17.6: the plans that an admin gives a user for nothing, with an end or without. One new table that no earlier version reads: going back to
-- 0.2.17 leaves it unread, and a user's `plan` column keeps what it held.
-- A plan that an admin gave by hand before this (17.10 wrote the column alone) becomes a gift with no end, for a user who holds no subscription, so
-- that the one rule of the plan does not take it back at the next event.
-- To go back: `DROP TABLE plan_grants;`.

CREATE TABLE "plan_grants" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "given_by" UUID,
    "ended_at" TIMESTAMPTZ(3),
    "end_reason" TEXT,

    CONSTRAINT "plan_grants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "plan_grants_end_check" CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at"),
    CONSTRAINT "plan_grants_end_reason_check" CHECK (
        ("ended_at" IS NULL AND "end_reason" IS NULL)
        OR ("ended_at" IS NOT NULL AND "end_reason" IN ('expired', 'taken-back', 'replaced'))
    )
);

CREATE INDEX "plan_grants_user_id_ended_at_idx" ON "plan_grants"("user_id", "ended_at");

CREATE INDEX "plan_grants_ended_at_ends_at_idx" ON "plan_grants"("ended_at", "ends_at");

-- At most one gift is in force for a user
CREATE UNIQUE INDEX "plan_grants_one_in_force_key" ON "plan_grants"("user_id") WHERE "ended_at" IS NULL;

ALTER TABLE "plan_grants" ADD CONSTRAINT "plan_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "plan_grants" ADD CONSTRAINT "plan_grants_given_by_fkey" FOREIGN KEY ("given_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "plan_grants" ("id", "user_id", "plan_id", "starts_at")
SELECT gen_random_uuid(), u."id", u."plan", now()
FROM "users" u
WHERE u."plan" <> 'free'
  AND NOT EXISTS (SELECT 1 FROM "subscriptions" s WHERE s."user_id" = u."id" AND s."state" <> 'ended');
