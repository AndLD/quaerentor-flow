-- 25.10: the review before a bot is in the bots library. It adds the settings (one row, made by the first save), the rules by tags with their tags, and
-- the facts of a review on the profile (when it was asked and by which rule, the name at the approval, the user's last edit). The tag of a rule is
-- `ON DELETE RESTRICT`, so that a tag a rule names is never deleted, whatever two admins do at once. The column `changed_since_approval` of 25.1,
-- which no code ever wrote, is dropped: "changed since the approval" is read from the dates and the name below, which every kind of change moves.
-- Nothing is set on: with no row in the settings both values are off and a bot is public as soon as its user publishes it.

-- AlterTable
ALTER TABLE "bot_profiles" DROP COLUMN "changed_since_approval",
ADD COLUMN     "edited_at" TIMESTAMPTZ(3),
ADD COLUMN     "review_asked_at" TIMESTAMPTZ(3),
ADD COLUMN     "review_basis" TEXT,
ADD COLUMN     "review_rule_id" UUID,
ADD COLUMN     "reviewed_name" TEXT;

-- CreateTable
CREATE TABLE "bot_review_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "unpaid" BOOLEAN NOT NULL DEFAULT false,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_review_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bot_review_rules" (
    "id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "review" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bot_review_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bot_review_rule_tags" (
    "rule_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,

    CONSTRAINT "bot_review_rule_tags_pkey" PRIMARY KEY ("rule_id","tag_id")
);

-- CreateIndex
CREATE INDEX "bot_review_rules_position_idx" ON "bot_review_rules"("position");

-- CreateIndex
CREATE INDEX "bot_review_rule_tags_tag_id_idx" ON "bot_review_rule_tags"("tag_id");

-- CreateIndex
CREATE INDEX "bot_profiles_review_idx" ON "bot_profiles"("review");

-- CreateIndex
CREATE INDEX "bot_profiles_review_rule_id_idx" ON "bot_profiles"("review_rule_id");

-- AddForeignKey
ALTER TABLE "bot_profiles" ADD CONSTRAINT "bot_profiles_review_rule_id_fkey" FOREIGN KEY ("review_rule_id") REFERENCES "bot_review_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_review_rule_tags" ADD CONSTRAINT "bot_review_rule_tags_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "bot_review_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bot_review_rule_tags" ADD CONSTRAINT "bot_review_rule_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "user_tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

