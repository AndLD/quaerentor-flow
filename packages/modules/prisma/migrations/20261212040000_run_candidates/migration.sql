-- CreateTable
CREATE TABLE "run_candidates" (
    "run_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "topic_id" TEXT NOT NULL,
    "part_id" TEXT,
    "query" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL,
    "found_by" TEXT[],
    "fate" TEXT NOT NULL,

    CONSTRAINT "run_candidates_pkey" PRIMARY KEY ("run_id","position")
);

-- AddForeignKey
ALTER TABLE "run_candidates" ADD CONSTRAINT "run_candidates_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

