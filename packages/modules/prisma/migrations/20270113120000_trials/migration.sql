-- 17.4: the trial of Pro (a week with no card, once for each account) and the length that an admin sets for it.
-- `trials.kind` is `real` (the account's own, one only: a unique index) or `test` (an admin's try on the page of test payments, 17.15, which uses up nothing).
-- No row of `trial_settings` is a week, as the code says. Two new tables that no earlier version reads: going back to 0.2.17 leaves them unread.
-- To go back: `DROP TABLE trial_settings; DROP TABLE trials;`.

CREATE TABLE "trials" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "noticed_ending_at" TIMESTAMPTZ(3),
    "noticed_last_day_at" TIMESTAMPTZ(3),

    CONSTRAINT "trials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trials_kind_check" CHECK ("kind" IN ('real', 'test')),
    CONSTRAINT "trials_span_check" CHECK ("ends_at" > "started_at")
);

CREATE TABLE "trial_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "days" INTEGER NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "changed_by" UUID,

    CONSTRAINT "trial_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trial_settings_one_row" CHECK ("id" = 1),
    CONSTRAINT "trial_settings_days_check" CHECK ("days" BETWEEN 1 AND 90)
);

CREATE INDEX "trials_user_id_idx" ON "trials"("user_id");
CREATE INDEX "trials_ended_at_ends_at_idx" ON "trials"("ended_at", "ends_at");
CREATE UNIQUE INDEX "trials_real_key" ON "trials"("user_id") WHERE "kind" = 'real';

ALTER TABLE "trials" ADD CONSTRAINT "trials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trial_settings" ADD CONSTRAINT "trial_settings_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
