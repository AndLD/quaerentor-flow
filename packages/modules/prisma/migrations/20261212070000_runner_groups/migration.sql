-- AlterTable
ALTER TABLE "bots" ADD COLUMN     "runner_group" TEXT NOT NULL DEFAULT 'default';

-- AlterTable
ALTER TABLE "runs" ADD COLUMN     "runner_group" TEXT NOT NULL DEFAULT 'default';
