-- I-153: the counts that limit how often the sign-up may be asked, by address and by email, in windows of an hour.
CREATE TABLE "request_counts" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "request_counts_pkey" PRIMARY KEY ("key","window_start")
);

-- CreateIndex
CREATE INDEX "request_counts_window_start_idx" ON "request_counts"("window_start");
