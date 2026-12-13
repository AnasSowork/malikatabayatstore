-- AlterTable
ALTER TABLE `orders`
  ADD COLUMN `callOutcome` ENUM('NONE', 'CONFIRMED', 'CANCELLED', 'CALLBACK') NOT NULL DEFAULT 'NONE',
  ADD COLUMN `calledAt` DATETIME(3) NULL,
  ADD COLUMN `calledByEmail` VARCHAR(255) NULL,
  ADD COLUMN `callAttempts` INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX `orders_callOutcome_idx` ON `orders`(`callOutcome`);
