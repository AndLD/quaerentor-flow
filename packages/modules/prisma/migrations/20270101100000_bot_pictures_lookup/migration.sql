-- I-194: a picture of a bot is served only while a snapshot or its owner's profile shows its key, so each request for a picture looks the key up.
-- The indexes only make that lookup fast (and the one that tells which files are unused); no row changes, and 0.2.7 ignores them.

-- CreateIndex
CREATE INDEX "bot_profiles_image_key_idx" ON "bot_profiles"("image_key") WHERE "image_key" IS NOT NULL;

-- CreateIndex
CREATE INDEX "bot_profiles_cover_image_key_idx" ON "bot_profiles"("cover_image_key") WHERE "cover_image_key" IS NOT NULL;

-- CreateIndex
CREATE INDEX "bot_snapshots_image_key_idx" ON "bot_snapshots"("image_key") WHERE "image_key" IS NOT NULL AND "status" IN ('public', 'waiting');

-- CreateIndex
CREATE INDEX "bot_snapshots_cover_image_key_idx" ON "bot_snapshots"("cover_image_key") WHERE "cover_image_key" IS NOT NULL AND "status" IN ('public', 'waiting');
