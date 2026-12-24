-- 14.10: the words of the website that an admin set (the texts, the questions and answers, the testimonials). A document with no row shows what the web app ships with.
-- CreateTable
CREATE TABLE "site_documents" (
    "key" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "site_documents_pkey" PRIMARY KEY ("key")
);
