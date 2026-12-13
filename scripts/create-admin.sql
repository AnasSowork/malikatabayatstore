-- Create admin user for MalikatAbayat Store (run in phpMyAdmin on u299601727_Malikat)
-- Login after this:
--   URL: https://malikatalabayat.com/admin/login
--   Email: admin@malikatalabayat.com
--   Password: MalikaAdmin2026
--
-- Requires table admin_users to exist first (import hostinger-import.sql if empty).

CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `passwordHash` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `admin_users_email_key`(`email`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

DELETE FROM `admin_users` WHERE `email` = 'admin@malikatalabayat.com';

INSERT INTO `admin_users` (`id`, `email`, `passwordHash`, `createdAt`)
VALUES (
  REPLACE(UUID(), '-', ''),
  'admin@malikatalabayat.com',
  '$2b$12$GVIhv3g3uyF6ansp520xUudH1n2Hd9YRIuHvDlKJvfyrngn9AFvxm',
  CURRENT_TIMESTAMP(3)
);
