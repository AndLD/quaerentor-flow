-- The presets of limits that the admins keep (task 13.19): a name and the limits it names, each a number or unlimited. A preset is copied to a
-- user when it is applied, so nothing refers to it.
CREATE TABLE "limit_presets" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "limits" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "limit_presets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "limit_presets_name_key" ON "limit_presets"("name");
