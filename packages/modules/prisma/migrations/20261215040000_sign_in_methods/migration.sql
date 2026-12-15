-- AlterTable: every account made before this has a password
ALTER TABLE "users" ADD COLUMN     "google_only" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "google_off" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "former_subject" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_former_subject_key" ON "users"("former_subject");
