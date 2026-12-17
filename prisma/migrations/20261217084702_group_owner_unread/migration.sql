-- AlterTable
ALTER TABLE `conversation` ADD COLUMN `ownerId` INTEGER NULL;

-- AlterTable
ALTER TABLE `member` ADD COLUMN `lastReadMessageId` INTEGER NOT NULL DEFAULT 0;
