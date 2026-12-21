-- CreateTable
CREATE TABLE "FittingPerson" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "encPath" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "kept" BOOLEAN NOT NULL DEFAULT false,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FittingPerson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fitting" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "who" TEXT NOT NULL,
    "personId" TEXT,
    "personKey" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "ownPieceId" TEXT,
    "variantId" TEXT,
    "productId" TEXT,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "colourHex" TEXT NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'QUEUED',
    "outputPath" TEXT,
    "beforePath" TEXT,
    "guard" JSONB,
    "c2pa" JSONB,
    "latencyMs" INTEGER,
    "savedAt" TIMESTAMP(3),
    "shareToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "Fitting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FittingPerson_userId_createdAt_idx" ON "FittingPerson"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Fitting_shareToken_key" ON "Fitting"("shareToken");

-- CreateIndex
CREATE INDEX "Fitting_userId_createdAt_idx" ON "Fitting"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Fitting_userId_personKey_idx" ON "Fitting"("userId", "personKey");

-- AddForeignKey
ALTER TABLE "FittingPerson" ADD CONSTRAINT "FittingPerson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fitting" ADD CONSTRAINT "Fitting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fitting" ADD CONSTRAINT "Fitting_personId_fkey" FOREIGN KEY ("personId") REFERENCES "FittingPerson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

