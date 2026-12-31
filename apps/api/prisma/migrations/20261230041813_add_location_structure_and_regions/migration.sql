-- CreateEnum
CREATE TYPE "LocationLevel" AS ENUM ('REGION', 'SITE', 'AREA');

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "district_code" TEXT,
ADD COLUMN     "holds_stock" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "level" "LocationLevel" NOT NULL DEFAULT 'SITE';

-- CreateTable
CREATE TABLE "provinces" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "provinces_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "cities" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "province_code" TEXT NOT NULL,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "districts" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city_code" TEXT NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "cities_province_code_idx" ON "cities"("province_code");

-- CreateIndex
CREATE INDEX "districts_city_code_idx" ON "districts"("city_code");

-- CreateIndex
CREATE INDEX "locations_level_idx" ON "locations"("level");

-- CreateIndex
CREATE INDEX "locations_district_code_idx" ON "locations"("district_code");

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_district_code_fkey" FOREIGN KEY ("district_code") REFERENCES "districts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cities" ADD CONSTRAINT "cities_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "provinces"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "districts" ADD CONSTRAINT "districts_city_code_fkey" FOREIGN KEY ("city_code") REFERENCES "cities"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
