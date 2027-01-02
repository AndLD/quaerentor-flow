-- 17.10: the plan "Contact sales" and the requests that come through its form. The plan is hidden (`visible` false) until an admin shows its card, and a
-- user may be given it by hand; 0.2.17 and 0.3.0 before this migration read neither, and a user of the plan `custom` is on the Free plan's limits for a
-- version that does not know it. The table holds what a visitor wrote (a name, an email and a message), which an admin deletes once it is answered.
-- To go back: `DELETE FROM plans WHERE id = 'custom'; DROP TABLE sales_requests;` after moving the users of the plan `custom` to another plan.

CREATE TABLE "sales_requests" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sales_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sales_requests_created_at_idx" ON "sales_requests"("created_at");

-- The lengths the form takes, held by the table whatever writes to it
ALTER TABLE "sales_requests" ADD CONSTRAINT "sales_requests_length_check"
    CHECK (char_length("name") BETWEEN 1 AND 100 AND char_length("email") BETWEEN 3 AND 320 AND char_length("message") BETWEEN 1 AND 2000);

INSERT INTO "plans" ("id", "name", "position", "visible", "updated_at")
    SELECT 'custom', 'Contact sales', COALESCE(MAX("position"), 0) + 1, false, now() FROM "plans"
    ON CONFLICT ("id") DO NOTHING;
