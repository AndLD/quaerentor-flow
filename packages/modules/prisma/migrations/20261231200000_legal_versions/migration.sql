-- 14.11: the versions of the legal pages that an admin published, with their texts and the time they take effect.
-- CreateTable
CREATE TABLE "legal_versions" (
    "id" UUID NOT NULL,
    "document" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "texts" JSONB NOT NULL,
    "summary_uk" TEXT NOT NULL,
    "summary_en" TEXT NOT NULL,
    "effective_at" TIMESTAMPTZ(3) NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL,
    "published_by" UUID,

    CONSTRAINT "legal_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "legal_versions_document_effective_at_idx" ON "legal_versions"("document", "effective_at");

-- CreateIndex
CREATE UNIQUE INDEX "legal_versions_document_version_key" ON "legal_versions"("document", "version");

-- AddForeignKey
ALTER TABLE "legal_versions" ADD CONSTRAINT "legal_versions_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
