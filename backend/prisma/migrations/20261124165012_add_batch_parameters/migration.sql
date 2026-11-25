-- AlterTable
ALTER TABLE `emails` ADD COLUMN `delay_between_emails` INTEGER NOT NULL DEFAULT 1000,
    ADD COLUMN `hourly_limit` INTEGER NOT NULL DEFAULT 50;
