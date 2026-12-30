-- 28.10: the page of the fetching servers. Two columns of the table of servers (when a server last passed a check, and the certificate it proved at its first one), and
-- the permission `fetchers.manage` in the super-admin role (record 0005: a migration that adds a permission adds it to that role too), and in no other role.
-- A row that exists was added by the command of 28.4, by hand and with the guide's own check: it stays usable, as checked when it was added.
-- Going back to 0.2.14 leaves the columns unread and the permission in the role, where nothing reads it (0.2.14 drops the permission names it does not know).
-- To drop the columns: `ALTER TABLE outside_fetchers DROP COLUMN checked_at, DROP COLUMN certificate_fingerprint`.

ALTER TABLE "outside_fetchers"
  ADD COLUMN "checked_at" TIMESTAMPTZ(3),
  ADD COLUMN "certificate_fingerprint" TEXT;

UPDATE "outside_fetchers" SET "checked_at" = "created_at";

-- The SHA-256 fingerprint of a certificate, as Node writes it: 32 bytes in upper case hexadecimal, with colons
ALTER TABLE "outside_fetchers"
  ADD CONSTRAINT "outside_fetchers_fingerprint"
  CHECK ("certificate_fingerprint" IS NULL OR "certificate_fingerprint" ~ '^[0-9A-F]{2}(:[0-9A-F]{2}){31}$');

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'outside.manage')]
    || ARRAY['fetchers.manage']
    || "permissions"[array_position("permissions", 'outside.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['fetchers.manage'])
  AND 'outside.manage' = ANY ("permissions");
