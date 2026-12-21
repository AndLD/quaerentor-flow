-- The personal digest (task 21.13): the private chat that a digest's messages went to, so that they can be deleted there.
ALTER TABLE "deliveries" ADD COLUMN "private_chat" TEXT;
