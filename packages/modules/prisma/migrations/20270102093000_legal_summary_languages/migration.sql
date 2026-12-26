-- 26.5: what a legal version changed may be written in every language of the website, not Ukrainian and English alone.
-- One nullable column that no earlier version reads: 0.2.8 ignores it, and a version already published keeps its two summaries and its texts untouched.
-- The way back is to drop the column; the summaries in Ukrainian and English stay where they are.

-- AlterTable
ALTER TABLE "legal_versions" ADD COLUMN     "summary_others" JSONB;
