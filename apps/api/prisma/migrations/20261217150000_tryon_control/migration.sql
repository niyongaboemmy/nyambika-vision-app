-- CreateEnum
CREATE TYPE "TryOnAccess" AS ENUM ('PUBLIC', 'PRIVATE', 'OFF');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "tryOn" "TryOnAccess" NOT NULL DEFAULT 'PUBLIC';

-- CreateTable
CREATE TABLE "LookShare" (
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LookShare_pkey" PRIMARY KEY ("token")
);

-- CreateTable
CREATE TABLE "TryOnPass" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountRwf" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "providerRef" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "generationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "TryOnPass_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LookShare_generationId_key" ON "LookShare"("generationId");

-- CreateIndex
CREATE INDEX "LookShare_userId_idx" ON "LookShare"("userId");

-- CreateIndex
CREATE INDEX "LookShare_productId_idx" ON "LookShare"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "TryOnPass_providerRef_key" ON "TryOnPass"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "TryOnPass_generationId_key" ON "TryOnPass"("generationId");

-- CreateIndex
CREATE INDEX "TryOnPass_userId_status_idx" ON "TryOnPass"("userId", "status");

-- AddForeignKey
ALTER TABLE "LookShare" ADD CONSTRAINT "LookShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LookShare" ADD CONSTRAINT "LookShare_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "Generation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TryOnPass" ADD CONSTRAINT "TryOnPass_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

