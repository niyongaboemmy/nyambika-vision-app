-- Who a garment is cut for, and which garments a shopper wears.
CREATE TYPE "Audience" AS ENUM ('WOMEN', 'MEN', 'UNISEX');
ALTER TABLE "User" ADD COLUMN "wears" "Audience";
ALTER TABLE "Product" ADD COLUMN "audience" "Audience" NOT NULL DEFAULT 'UNISEX';

-- Existing pieces, by the same rule as audienceFor() in @nyambika/contracts. Makers can correct any of them.
UPDATE "Product" SET "audience" = 'WOMEN'
 WHERE lower("category") IN ('dress', 'skirt', 'umushanana', 'wrap', 'blouse', 'gown')
    OR "title" ~* '\m(dress|gown|skirt|blouse|bodice|sundress|umushanana)\M';
UPDATE "Product" p SET "audience" = 'MEN'
  FROM "SizeChart" c
 WHERE c."id" = p."sizeChartId" AND p."audience" = 'UNISEX' AND c."name" ~* '\mmen';
