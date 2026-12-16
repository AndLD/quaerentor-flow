-- AlterTable
ALTER TABLE "library_entries" ADD COLUMN     "feed_by_hand" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "feed_id" UUID,
ADD COLUMN     "feed_missing" TEXT,
ADD COLUMN     "feed_searched_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "library_uses" ADD COLUMN     "feed_language" TEXT,
ADD COLUMN     "found" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "found_by_run" UUID,
ADD COLUMN     "kept_runs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "topics" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "run_candidates" ADD COLUMN     "kept_part_id" TEXT,
ADD COLUMN     "kept_topic_id" TEXT;

-- AddForeignKey
ALTER TABLE "library_entries" ADD CONSTRAINT "library_entries_feed_id_fkey" FOREIGN KEY ("feed_id") REFERENCES "library_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

