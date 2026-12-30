-- 28.5: the permission of the page of the outside sources (record 0005: a migration that adds a permission adds it to the super-admin role too). No table
-- changes: the page reads and writes the tables of 28.1, 28.2 and 28.4. Going back to 0.2.14 leaves the permission in the role, where nothing reads it.
UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'requests.block')]
    || ARRAY['outside.manage']
    || "permissions"[array_position("permissions", 'requests.block') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['outside.manage'])
  AND 'requests.block' = ANY ("permissions");
