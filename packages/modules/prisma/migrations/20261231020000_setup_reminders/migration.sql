-- Setup reminders (task 21.12): a reminder sent to a user's private chat, once for the first setup and once for the second guide.
-- CreateTable
CREATE TABLE "setup_reminders" (
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "setup_reminders_pkey" PRIMARY KEY ("user_id","kind")
);

-- AddForeignKey
ALTER TABLE "setup_reminders" ADD CONSTRAINT "setup_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
