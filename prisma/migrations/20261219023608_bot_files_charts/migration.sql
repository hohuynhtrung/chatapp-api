-- AlterTable
ALTER TABLE `botmessage` ADD COLUMN `attachments` JSON NULL,
    ADD COLUMN `charts` JSON NULL;

-- CreateTable
CREATE TABLE `BotFile` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `botChatId` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `storedName` VARCHAR(80) NOT NULL,
    `kind` VARCHAR(10) NOT NULL,
    `size` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `BotFile_botChatId_idx`(`botChatId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `BotFile` ADD CONSTRAINT `BotFile_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BotFile` ADD CONSTRAINT `BotFile_botChatId_fkey` FOREIGN KEY (`botChatId`) REFERENCES `BotChat`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
