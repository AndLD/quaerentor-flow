-- CreateTable
CREATE TABLE "setup_marks" (
    "user_id" UUID NOT NULL,
    "step" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "setup_marks_pkey" PRIMARY KEY ("user_id","step")
);

-- AddForeignKey
ALTER TABLE "setup_marks" ADD CONSTRAINT "setup_marks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
