-- 28.4: the fetching servers of the outside reads (record 0015). Both tables are new and empty: on production the main server fetches alone, as in 0.2.14,
-- and nothing writes them before the command of 28.4 (and the page of 28.10 after it).
-- Going back to 0.2.14 leaves both unread: 0.2.14 knows nothing of them. To drop them: `DROP TABLE outside_fetchers; DROP TABLE outside_fetching_rules`.

-- CreateTable
CREATE TABLE "outside_fetchers" (
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "public_address" TEXT NOT NULL,
    "sealed_secret" TEXT NOT NULL,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outside_fetchers_pkey" PRIMARY KEY ("name"),
    -- The main server has the name `main` and is not in the table
    CONSTRAINT "outside_fetchers_name" CHECK ("name" ~ '^[a-z][a-z0-9-]{0,39}$' AND "name" <> 'main')
);

-- CreateTable
CREATE TABLE "outside_fetching_rules" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "rules" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outside_fetching_rules_pkey" PRIMARY KEY ("id"),
    -- One record
    CONSTRAINT "outside_fetching_rules_one" CHECK ("id" = 1)
);
