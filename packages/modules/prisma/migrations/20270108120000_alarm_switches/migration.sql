-- I-245: the switches of the kinds of message of the alarm chat, and the permission `alarms.manage` in the super-admin role (record 0005: a migration that
-- adds a permission adds it to that role too), and in no other role. A kind with no row is on, so that nothing changes at the release.
-- Going back to 0.2.16 leaves the table unread and the permission in the role, where nothing reads it (0.2.16 drops the permission names it does not know).
-- To drop the table: `DROP TABLE alarm_switches`.

CREATE TABLE "alarm_switches" (
    "kind" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "changed_by" UUID,

    CONSTRAINT "alarm_switches_pkey" PRIMARY KEY ("kind")
);

ALTER TABLE "alarm_switches" ADD CONSTRAINT "alarm_switches_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "roles"
SET "permissions" = "permissions"[1:array_position("permissions", 'maintenance.manage')]
    || ARRAY['alarms.manage']
    || "permissions"[array_position("permissions", 'maintenance.manage') + 1:]
WHERE "id" = '00000000-0000-4000-8000-000000000001'
  AND NOT ("permissions" @> ARRAY['alarms.manage'])
  AND 'maintenance.manage' = ANY ("permissions");
