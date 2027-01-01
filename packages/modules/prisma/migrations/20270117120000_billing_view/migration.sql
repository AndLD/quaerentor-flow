-- 17.8: the permission `billing.view` (the admins' page of the subscriptions and the payments) in the super-admin role (record 0005: a migration that
-- adds a permission adds it to that role too), and in no other role. No table changes.
-- Going back leaves the permission in the role, where nothing reads it (an older build drops the permission names it does not know).

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'buying.manage')]
    || ARRAY['billing.view']
    || "permissions"[array_position("permissions", 'buying.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['billing.view'])
  AND 'buying.manage' = ANY ("permissions");
