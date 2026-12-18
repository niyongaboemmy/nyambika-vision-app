-- How close a shopper likes clothes to sit; moves their size advice.
CREATE TYPE "Fit" AS ENUM ('CLOSE', 'REGULAR', 'LOOSE');
ALTER TABLE "User" ADD COLUMN "fit" "Fit" NOT NULL DEFAULT 'REGULAR';

-- "wears" is now the shopper's gender, WOMEN or MEN. "Everything" is gone: those shoppers are asked again.
UPDATE "User" SET "wears" = NULL WHERE "wears" = 'UNISEX';
