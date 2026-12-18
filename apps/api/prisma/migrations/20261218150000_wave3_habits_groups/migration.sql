-- AlterTable
ALTER TABLE "BagItem" ADD COLUMN     "giftAccessId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "giftAccessId" TEXT;

-- CreateTable
CREATE TABLE "Habit" (
    "userId" TEXT NOT NULL,
    "morning" BOOLEAN NOT NULL DEFAULT false,
    "morningHour" INTEGER NOT NULL DEFAULT 7,
    "place" TEXT NOT NULL DEFAULT 'Kigali',
    "dressShop" BOOLEAN NOT NULL DEFAULT false,
    "dressedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Habit_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "MorningLook" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "weather" JSONB,
    "reason" TEXT NOT NULL DEFAULT '',
    "status" "GenerationStatus" NOT NULL DEFAULT 'QUEUED',
    "twinKey" TEXT NOT NULL DEFAULT '',
    "outputPath" TEXT,
    "guard" JSONB,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MorningLook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GiftAccess" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "giverId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "GiftAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GiftLook" (
    "id" TEXT NOT NULL,
    "accessId" TEXT NOT NULL,
    "giverId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'QUEUED',
    "twinKey" TEXT NOT NULL DEFAULT '',
    "outputPath" TEXT,
    "guard" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GiftLook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyGroup" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TIMESTAMP(3),
    "fabricPath" TEXT NOT NULL,
    "colourHex" TEXT NOT NULL DEFAULT '#808080',
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilyGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyMember" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "batchId" TEXT,
    "pieceId" TEXT,
    "showLook" BOOLEAN NOT NULL DEFAULT true,
    "shareSizes" BOOLEAN NOT NULL DEFAULT false,
    "size" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilyMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MorningLook_userId_day_idx" ON "MorningLook"("userId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MorningLook_userId_day_rank_key" ON "MorningLook"("userId", "day", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "GiftAccess_token_key" ON "GiftAccess"("token");

-- CreateIndex
CREATE INDEX "GiftAccess_ownerId_idx" ON "GiftAccess"("ownerId");

-- CreateIndex
CREATE INDEX "GiftLook_accessId_idx" ON "GiftLook"("accessId");

-- CreateIndex
CREATE UNIQUE INDEX "GiftLook_accessId_variantId_twinKey_key" ON "GiftLook"("accessId", "variantId", "twinKey");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyGroup_token_key" ON "FamilyGroup"("token");

-- CreateIndex
CREATE INDEX "FamilyGroup_hostId_idx" ON "FamilyGroup"("hostId");

-- CreateIndex
CREATE INDEX "FamilyMember_userId_idx" ON "FamilyMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyMember_groupId_userId_key" ON "FamilyMember"("groupId", "userId");

-- AddForeignKey
ALTER TABLE "FamilyMember" ADD CONSTRAINT "FamilyMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "FamilyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

