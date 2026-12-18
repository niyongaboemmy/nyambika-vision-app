-- CreateTable
CREATE TABLE "SewRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ownPieceId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "toName" TEXT,
    "pageId" TEXT,
    "spec" JSONB NOT NULL,
    "note" TEXT,
    "sharePreview" BOOLEAN NOT NULL DEFAULT false,
    "sharePhone" BOOLEAN NOT NULL DEFAULT true,
    "openedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SewRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SewRequest_token_key" ON "SewRequest"("token");

-- CreateIndex
CREATE INDEX "SewRequest_userId_createdAt_idx" ON "SewRequest"("userId", "createdAt");

