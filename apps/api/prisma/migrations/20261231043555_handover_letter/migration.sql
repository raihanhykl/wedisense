-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "acknowledged_by_user_id" UUID,
ADD COLUMN     "handed_over_by_user_id" UUID,
ADD COLUMN     "legal_name" TEXT;

-- AlterTable
ALTER TABLE "handover_form_items" ADD COLUMN     "item_type" TEXT,
ALTER COLUMN "asset_id" DROP NOT NULL,
ALTER COLUMN "asset_number" DROP NOT NULL;

-- AlterTable
ALTER TABLE "handover_forms" ADD COLUMN     "department" TEXT;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_handed_over_by_user_id_fkey" FOREIGN KEY ("handed_over_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_acknowledged_by_user_id_fkey" FOREIGN KEY ("acknowledged_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
