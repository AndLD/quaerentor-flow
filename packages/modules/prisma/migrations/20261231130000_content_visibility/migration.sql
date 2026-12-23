-- 14.14: which public content of the website is visible. An entry with no row is hidden.
-- CreateTable
CREATE TABLE "site_content_visibility" (
    "key" TEXT NOT NULL,
    "visible" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "site_content_visibility_pkey" PRIMARY KEY ("key")
);

-- The two permissions of the content, given to the super-admin role only (record 0005: a migration that adds a permission adds it here too)
UPDATE "roles"
SET "permissions" = "permissions"
    || CASE WHEN 'content.visibility' = ANY ("permissions") THEN ARRAY[]::TEXT[] ELSE ARRAY['content.visibility'] END
    || CASE WHEN 'content.preview' = ANY ("permissions") THEN ARRAY[]::TEXT[] ELSE ARRAY['content.preview'] END
WHERE "id" = '00000000-0000-4000-8000-000000000001';
