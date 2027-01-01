-- 17.15: the page of test payments. `billing.test` goes into the super-admin role after `buying.manage` (record 0005: a migration that adds a
-- permission adds it to that role too). No table changes: a test subscription, checkout and event already record their mode (17.3), and the
-- test store is a gateway of its own (`creem-test`). No row of production is written but the role's.
--
-- To go back: `UPDATE roles SET permissions = array_remove(permissions, 'billing.test');`.

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'buying.manage')]
    || ARRAY['billing.test']
    || "permissions"[array_position("permissions", 'buying.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['billing.test'])
  AND 'buying.manage' = ANY ("permissions");
