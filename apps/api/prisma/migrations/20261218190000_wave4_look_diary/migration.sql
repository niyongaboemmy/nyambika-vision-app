-- AlterTable
ALTER TABLE "WardrobeEvent" ADD COLUMN     "diaryHintAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "WearEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "wornOn" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "pieces" JSONB NOT NULL,
    "imagePath" TEXT,
    "imagePublic" BOOLEAN NOT NULL DEFAULT false,
    "occasion" TEXT,
    "withWhom" TEXT,
    "eventId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WearEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WearEntry_userId_wornOn_idx" ON "WearEntry"("userId", "wornOn");

-- CreateIndex
CREATE UNIQUE INDEX "WearEntry_userId_source_sourceId_wornOn_key" ON "WearEntry"("userId", "source", "sourceId", "wornOn");


