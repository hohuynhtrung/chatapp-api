/*
  Warnings:

  - A unique constraint covering the columns `[code]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `user` ADD COLUMN `code` VARCHAR(10) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `User_code_key` ON `User`(`code`);
