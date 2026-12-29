-- CreateEnum
CREATE TYPE "SmsOrderKind" AS ENUM ('SALE', 'RTO');

-- AlterTable
ALTER TABLE "sms_order_lines" ADD COLUMN     "planned_handover_date" DATE;

-- AlterTable
ALTER TABLE "sms_orders" ADD COLUMN     "kind" "SmsOrderKind" NOT NULL DEFAULT 'SALE',
ALTER COLUMN "spk_number" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "sms_order_lines_planned_handover_date_idx" ON "sms_order_lines"("planned_handover_date");

-- CreateIndex
CREATE INDEX "sms_orders_kind_idx" ON "sms_orders"("kind");
