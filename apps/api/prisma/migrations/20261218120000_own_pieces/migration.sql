-- CreateTable
CREATE TABLE "OwnPiece" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "owned" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "colourHex" TEXT NOT NULL,
    "cutoutPath" TEXT NOT NULL,
    "style" TEXT,
    "fabricPath" TEXT,
    "batchId" TEXT,
    "status" "GenerationStatus",
    "twinKey" TEXT,
    "outputPath" TEXT,
    "guard" JSONB,
    "c2pa" JSONB,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "OwnPiece_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OwnPiece_userId_createdAt_idx" ON "OwnPiece"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnPiece_batchId_idx" ON "OwnPiece"("batchId");

-- AddForeignKey
ALTER TABLE "OwnPiece" ADD CONSTRAINT "OwnPiece_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

