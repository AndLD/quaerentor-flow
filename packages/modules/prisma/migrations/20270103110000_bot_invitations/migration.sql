-- 22.3: a person is invited to a bot by their email and answers in the cabinet. Three new tables that no earlier version reads: 0.2.10 ignores them, and the
-- way back is to drop them. An invitation holds the address typed by the owner, which is erased with the row when the invitation ends; no link is kept.

-- CreateTable
CREATE TABLE "bot_invitations" (
    "id" UUID NOT NULL,
    "bot_id" UUID NOT NULL,
    "invited_by" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "access" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "paused_at" TIMESTAMPTZ(3),

    CONSTRAINT "bot_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bot_invitation_refusals" (
    "user_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_invitation_refusals_pkey" PRIMARY KEY ("user_id","owner_id")
);

-- CreateTable
CREATE TABLE "bot_invitation_sends" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_invitation_sends_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bot_invitations_email_idx" ON "bot_invitations"("email");

-- CreateIndex
CREATE INDEX "bot_invitations_expires_at_idx" ON "bot_invitations"("expires_at");

-- CreateIndex
CREATE INDEX "bot_invitations_invited_by_idx" ON "bot_invitations"("invited_by");

-- CreateIndex
CREATE UNIQUE INDEX "bot_invitations_bot_id_email_key" ON "bot_invitations"("bot_id", "email");

-- CreateIndex
CREATE INDEX "bot_invitation_refusals_owner_id_idx" ON "bot_invitation_refusals"("owner_id");

-- CreateIndex
CREATE INDEX "bot_invitation_sends_user_id_at_idx" ON "bot_invitation_sends"("user_id", "at");

-- CreateIndex
CREATE INDEX "bot_invitation_sends_at_idx" ON "bot_invitation_sends"("at");

-- AddForeignKey
ALTER TABLE "bot_invitations" ADD CONSTRAINT "bot_invitations_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_invitations" ADD CONSTRAINT "bot_invitations_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_invitation_refusals" ADD CONSTRAINT "bot_invitation_refusals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_invitation_refusals" ADD CONSTRAINT "bot_invitation_refusals_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_invitation_sends" ADD CONSTRAINT "bot_invitation_sends_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
