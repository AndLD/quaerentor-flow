-- 13.16: whether the identity provider proved the email (the waiting list lets in only those with a proof), and the groups of the waiting list let in by a number.
ALTER TABLE "users" ADD COLUMN "email_confirmed" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "waitlist_groups" (
    "id" UUID NOT NULL,
    "admitted_at" TIMESTAMPTZ(3) NOT NULL,
    "requested" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,

    CONSTRAINT "waitlist_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist_group_members" (
    "user_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,

    CONSTRAINT "waitlist_group_members_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "waitlist_groups_admitted_at_idx" ON "waitlist_groups"("admitted_at");

-- CreateIndex
CREATE INDEX "waitlist_group_members_group_id_idx" ON "waitlist_group_members"("group_id");

-- AddForeignKey
ALTER TABLE "waitlist_group_members" ADD CONSTRAINT "waitlist_group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_group_members" ADD CONSTRAINT "waitlist_group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "waitlist_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
