-- 28.1: the limits that the admins set for the sources that the service reads from outside (record 0015). A row replaces the default of the code (Google News
-- 2 to 3 seconds apart, every other source none); a row with every part empty switches a limit off. Nothing writes the table before 28.5, so it is empty and the
-- defaults stand.
-- Going back to 0.2.14 leaves the table unread: 0.2.14 knows nothing of it, and keeps the pause of Google News by the number in each bot's settings, which this
-- release leaves in the versions as they were. To drop it is `DROP TABLE outside_source_limits`.

-- CreateTable
CREATE TABLE "outside_source_limits" (
    "source" TEXT NOT NULL,
    "pause_from_ms" INTEGER,
    "pause_to_ms" INTEGER,
    "per_minute" INTEGER,
    "per_hour" INTEGER,
    "at_once" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outside_source_limits_pkey" PRIMARY KEY ("source"),
    -- A pause has both ends or none, the end is not under the start, and a number of requests is at least one
    CONSTRAINT "outside_source_limits_pause" CHECK (
        ("pause_from_ms" IS NULL AND "pause_to_ms" IS NULL)
        OR ("pause_from_ms" IS NOT NULL AND "pause_to_ms" IS NOT NULL AND "pause_from_ms" >= 0 AND "pause_to_ms" >= "pause_from_ms")
    ),
    CONSTRAINT "outside_source_limits_counts" CHECK (
        ("per_minute" IS NULL OR "per_minute" >= 1)
        AND ("per_hour" IS NULL OR "per_hour" >= 1)
        AND ("at_once" IS NULL OR "at_once" >= 1)
    )
);
