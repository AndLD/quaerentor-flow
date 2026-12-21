-- CreateTable
CREATE TABLE "email_log" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "template" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message_id" TEXT,
    "detail" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "email_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_log_message_id_key" ON "email_log"("message_id");

-- CreateIndex
CREATE INDEX "email_log_at_id_idx" ON "email_log"("at", "id");

-- CreateIndex
CREATE INDEX "email_log_status_at_idx" ON "email_log"("status", "at");

-- AddForeignKey
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
