-- CreateTable
CREATE TABLE "ongoing_alarms" (
    "name" TEXT NOT NULL,
    "since" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ongoing_alarms_pkey" PRIMARY KEY ("name")
);
