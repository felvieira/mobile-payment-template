CREATE TABLE "UsageCounter" (
  "userId" TEXT NOT NULL,
  "feature" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "used" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "UsageCounter_pkey" PRIMARY KEY ("userId", "feature", "periodStart"),
  CONSTRAINT "UsageCounter_used_check" CHECK ("used" >= 0)
);
