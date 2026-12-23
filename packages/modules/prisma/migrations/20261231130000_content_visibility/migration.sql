-- 14.14: which public content of the website is visible. An entry with no row is hidden.
-- CreateTable
CREATE TABLE "site_content_visibility" (
    "key" TEXT NOT NULL,
    "visible" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "site_content_visibility_pkey" PRIMARY KEY ("key")
);

-- The two permissions of the content, given to the super-admin role only (record 0005: a migration that adds a permission adds it here too),
-- in the place of the catalog: after 'content.manage'
UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'content.manage')]
    || ARRAY['content.visibility', 'content.preview']
    || "permissions"[array_position("permissions", 'content.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['content.visibility', 'content.preview'])
  AND 'content.manage' = ANY ("permissions");
