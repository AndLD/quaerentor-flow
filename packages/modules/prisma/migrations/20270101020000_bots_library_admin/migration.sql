-- 25.7: the bots library in the admin area. It makes no table or column (the profile of 25.1 holds what the admins set); it only gives the
-- two permissions of the page to the super-admin role (record 0005: a migration that adds a permission adds it here too), in the place of the
-- catalog: after 'library.review'
UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'library.review')]
    || ARRAY['bots_library.view', 'bots_library.manage']
    || "permissions"[array_position("permissions", 'library.review') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['bots_library.view', 'bots_library.manage'])
  AND 'library.review' = ANY ("permissions");
