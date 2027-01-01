-- 17.15: the page of test payments. `billing.test` goes into the super-admin role after `buying.manage` (record 0005: a migration that adds a
-- permission adds it to that role too). `users.plan_without_tests` is the plan a user holds without the tests of that page, which the rule of the
-- plan writes beside `plan`; no test exists before this release, so it is `plan` for every user. A test subscription, checkout and event already
-- record their mode (17.3), and the test store is a gateway of its own (`creem-test`).
--
-- To go back: `ALTER TABLE users DROP COLUMN plan_without_tests; UPDATE roles SET permissions = array_remove(permissions, 'billing.test');`.

ALTER TABLE "users" ADD COLUMN "plan_without_tests" TEXT NOT NULL DEFAULT 'free';
UPDATE "users" SET "plan_without_tests" = "plan";

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'buying.manage')]
    || ARRAY['billing.test']
    || "permissions"[array_position("permissions", 'buying.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['billing.test'])
  AND 'buying.manage' = ANY ("permissions");
