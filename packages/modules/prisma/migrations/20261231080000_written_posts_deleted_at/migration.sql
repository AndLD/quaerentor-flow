-- I-128: the retention empties the posts of previews and of test runs after their period; the row stays and says when.
ALTER TABLE "written_posts" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);
