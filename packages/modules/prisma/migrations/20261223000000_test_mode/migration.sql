-- CreateTable
CREATE TABLE "test_residence_answers" (
    "user_id" UUID NOT NULL,
    "outside" BOOLEAN NOT NULL,
    "answered_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_residence_answers_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "test_post_sends" (
    "run_id" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "sent_messages" INTEGER NOT NULL DEFAULT 0,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_post_sends_pkey" PRIMARY KEY ("run_id")
);

-- CreateTable
CREATE TABLE "test_waits" (
    "user_id" UUID NOT NULL,
    "asked_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "test_waits_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "test_residence_answers" ADD CONSTRAINT "test_residence_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_post_sends" ADD CONSTRAINT "test_post_sends_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_waits" ADD CONSTRAINT "test_waits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
