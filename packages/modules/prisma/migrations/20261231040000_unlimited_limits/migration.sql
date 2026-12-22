-- A limit of one user may be unlimited (task 13.18): the names of the limits set to unlimited, beside the numbers that the other columns hold.
-- The tests of the editor of the data requests in 24 hours is a limit of the user too, no longer one number for all.
ALTER TABLE "user_limit_overrides" ADD COLUMN "unlimited" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "user_limit_overrides" ADD COLUMN "data_request_tests_per_day" INTEGER;
