-- 18.1: the tables of the module `support` (record 0010), both halves at once so that 18.2 (the users' reports) and 18.3 (the incidents) are built
-- side by side: a report with its messages and their pictures, an incident with the users and bots it hit, and the clean-up of the incidents. The
-- permissions `support.view` and `support.manage` are in the catalog and in the super-admin role since 13.1.
-- New tables that no earlier version reads: going back to 0.3.0 leaves them unread.
-- To go back: `DROP TABLE incident_cleanup, incident_hits, incidents, support_pictures, support_messages, support_reports;`.

CREATE TABLE "support_reports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "browser" TEXT NOT NULL,
    "bot_id" UUID,
    "run_id" UUID,
    "assignee_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "support_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_reports_kind_check" CHECK ("kind" IN ('problem', 'idea', 'payment', 'question')),
    CONSTRAINT "support_reports_status_check" CHECK ("status" IN ('new', 'in_progress', 'resolved', 'wont_fix')),
    CONSTRAINT "support_reports_closed_check" CHECK (("status" IN ('resolved', 'wont_fix')) = ("closed_at" IS NOT NULL))
);

CREATE TABLE "support_messages" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "author" TEXT NOT NULL,
    "author_id" UUID,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_messages_author_check" CHECK ("author" IN ('user', 'admin'))
);

CREATE TABLE "support_pictures" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "support_pictures_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_pictures_position_check" CHECK ("position" BETWEEN 0 AND 2)
);

CREATE TABLE "incidents" (
    "id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "severity_by_hand" BOOLEAN NOT NULL DEFAULT false,
    "count" INTEGER NOT NULL DEFAULT 1,
    "first_at" TIMESTAMPTZ(3) NOT NULL,
    "last_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "sentry_issue" TEXT,
    "assignee_id" UUID,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "incidents_source_check" CHECK ("source" IN ('request', 'run', 'stage', 'job', 'empty_runs', 'items_drop')),
    CONSTRAINT "incidents_status_check" CHECK ("status" IN ('open', 'closed')),
    CONSTRAINT "incidents_severity_check" CHECK ("severity" IN ('critical', 'high', 'medium', 'low')),
    CONSTRAINT "incidents_count_check" CHECK ("count" >= 1),
    CONSTRAINT "incidents_closed_check" CHECK (("status" = 'closed') = ("closed_at" IS NOT NULL))
);

CREATE TABLE "incident_hits" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "bot_id" UUID,
    "first_at" TIMESTAMPTZ(3) NOT NULL,
    "last_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "incident_hits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "incident_cleanup" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL,
    "days" INTEGER NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "changed_by" UUID,

    CONSTRAINT "incident_cleanup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "incident_cleanup_one_row_check" CHECK ("id" = 1),
    CONSTRAINT "incident_cleanup_days_check" CHECK ("days" BETWEEN 1 AND 3650)
);

CREATE INDEX "support_reports_user_id_created_at_idx" ON "support_reports"("user_id", "created_at");

CREATE INDEX "support_reports_status_updated_at_idx" ON "support_reports"("status", "updated_at");

CREATE INDEX "support_reports_assignee_id_idx" ON "support_reports"("assignee_id");

CREATE INDEX "support_reports_bot_id_idx" ON "support_reports"("bot_id");

CREATE INDEX "support_reports_run_id_idx" ON "support_reports"("run_id");

CREATE INDEX "support_messages_report_id_created_at_idx" ON "support_messages"("report_id", "created_at");

CREATE INDEX "support_messages_author_id_idx" ON "support_messages"("author_id");

CREATE UNIQUE INDEX "support_pictures_key_key" ON "support_pictures"("key");

CREATE UNIQUE INDEX "support_pictures_message_id_position_key" ON "support_pictures"("message_id", "position");

CREATE INDEX "incidents_fingerprint_last_at_idx" ON "incidents"("fingerprint", "last_at");

CREATE INDEX "incidents_status_last_at_idx" ON "incidents"("status", "last_at");

CREATE INDEX "incidents_closed_at_idx" ON "incidents"("closed_at");

CREATE INDEX "incidents_assignee_id_idx" ON "incidents"("assignee_id");

-- At most one open incident for a fingerprint: a repeat counts on it, and two runners that see the same failure at once make one.
CREATE UNIQUE INDEX "incidents_open_fingerprint_key" ON "incidents"("fingerprint") WHERE "status" = 'open';

CREATE INDEX "incident_hits_incident_id_last_at_idx" ON "incident_hits"("incident_id", "last_at");

CREATE INDEX "incident_hits_user_id_idx" ON "incident_hits"("user_id");

CREATE INDEX "incident_hits_bot_id_idx" ON "incident_hits"("bot_id");

-- One row for an incident, a user and a bot, a user's hit with no bot included.
CREATE UNIQUE INDEX "incident_hits_incident_id_user_id_bot_id_key" ON "incident_hits"("incident_id", "user_id", "bot_id") NULLS NOT DISTINCT;

ALTER TABLE "support_reports" ADD CONSTRAINT "support_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "support_reports" ADD CONSTRAINT "support_reports_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_reports" ADD CONSTRAINT "support_reports_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_reports" ADD CONSTRAINT "support_reports_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "support_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_pictures" ADD CONSTRAINT "support_pictures_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "support_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "incidents" ADD CONSTRAINT "incidents_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "incident_hits" ADD CONSTRAINT "incident_hits_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "incident_hits" ADD CONSTRAINT "incident_hits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "incident_hits" ADD CONSTRAINT "incident_hits_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "incident_cleanup" ADD CONSTRAINT "incident_cleanup_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
