-- CreateTable
CREATE TABLE "Backup" (
    "id" BIGSERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Backup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Backup_code_key" ON "Backup"("code");
