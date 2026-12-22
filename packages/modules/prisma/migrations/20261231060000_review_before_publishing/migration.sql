-- The review of a run's post before it is published (task 24.1): a post waits for its user, who publishes or discards it, or it expires.
-- A bot's switch lives in its configuration's versions (a JSON column), so no column of the bots changes.
CREATE TABLE "run_reviews" (
    "run_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "edits" JSONB,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "run_reviews_pkey" PRIMARY KEY ("run_id")
);

CREATE INDEX "run_reviews_state_expires_at_idx" ON "run_reviews"("state", "expires_at");

CREATE INDEX "run_reviews_user_id_state_idx" ON "run_reviews"("user_id", "state");

ALTER TABLE "run_reviews" ADD CONSTRAINT "run_reviews_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
