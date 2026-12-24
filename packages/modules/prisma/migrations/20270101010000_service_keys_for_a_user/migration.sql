-- The users whose bots work on the service's keys, chosen by an admin (task 13.21)
CREATE TABLE "service_key_users" (
    "user_id" UUID NOT NULL,
    "enabled_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_key_users_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "service_key_users" ADD CONSTRAINT "service_key_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- How much of a key's use was the bots' of those users, apart from the test runs'
ALTER TABLE "service_key_usage" ADD COLUMN "bot_requests" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "service_key_days" ADD COLUMN "bot_requests" INTEGER NOT NULL DEFAULT 0;
