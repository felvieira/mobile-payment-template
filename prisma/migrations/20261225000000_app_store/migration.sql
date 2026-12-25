-- AlterEnum
ALTER TYPE "PaymentProvider" ADD VALUE 'APP_STORE';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "appAccountToken" UUID NOT NULL DEFAULT gen_random_uuid();

-- CreateIndex
CREATE UNIQUE INDEX "User_appAccountToken_key" ON "User"("appAccountToken");

