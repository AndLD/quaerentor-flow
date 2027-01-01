-- 17.9: what a user keeps active when their plan shrinks. `plan_choices` is one row for an account whose plan shrank (written by the rule of the plan, in the transaction that
-- lowers it), `plan_rests` the topics and fixed items the plan leaves out for now, and `bot_guests.keep_first` the guests an owner chose to keep before the others.
-- **Nothing here changes a bot, a topic or a guest of any account**: the tables start empty and the column false, so an account that is over a limit today (on the Free plan) is left as it is.
-- New tables and one defaulted column that no earlier version reads. To go back to 0.2.17: `DROP TABLE plan_rests; DROP TABLE plan_choices; ALTER TABLE bot_guests DROP COLUMN keep_first;`
-- (a bot the service paused with the reason `plan` is then read as paused by someone else: resume it by hand).

CREATE TABLE "plan_choices" (
    "user_id" UUID NOT NULL,
    "from_plan" TEXT NOT NULL,
    "to_plan" TEXT NOT NULL,
    "shrunk_at" TIMESTAMPTZ(3) NOT NULL,
    "applied_at" TIMESTAMPTZ(3),
    "chosen_at" TIMESTAMPTZ(3),
    "chosen" JSONB,
    "chosen_limits" JSONB,

    CONSTRAINT "plan_choices_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "plan_choices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "plan_rests" (
    "bot_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "since" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plan_rests_pkey" PRIMARY KEY ("bot_id", "kind", "ref"),
    CONSTRAINT "plan_rests_kind_check" CHECK ("kind" IN ('topic', 'fixed_item')),
    CONSTRAINT "plan_rests_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "bot_guests" ADD COLUMN "keep_first" BOOLEAN NOT NULL DEFAULT false;
