import { hash } from "bcryptjs";
import type { PrismaClient } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Hostinger often ships schema via runtime repairs instead of a clean
 * `prisma migrate deploy` history. Keep staff roles + call tracking columns
 * aligned so CALLER / TRACKER logins work after deploy.
 */

type SqlClient = Pick<PrismaClient, "$queryRaw" | "$executeRawUnsafe" | "$executeRaw">;

const ROLE_MIGRATION = "20261213140000_admin_user_role";
const TRACKER_MIGRATION = "20261213160000_admin_role_tracker";
const CALL_OUTCOME_MIGRATION = "20261213150000_order_call_outcome";

let pending: Promise<void> | null = null;

export function ensureStaffSchema(client: SqlClient): Promise<void> {
  if (!pending) {
    pending = applyStaffSchema(client).catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

async function applyStaffSchema(client: SqlClient) {
  await ensureAdminRoleColumn(client);
  await ensureCallOutcomeColumns(client);
  await ensureStaffAccounts(client);
}

async function columnExists(
  client: SqlClient,
  table: string,
  column: string,
): Promise<boolean> {
  const rows = await client.$queryRaw<Array<{ n: bigint | number }>>`
    SELECT COUNT(*) AS n
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = ${table}
      AND column_name = ${column}
  `;
  return Number(rows[0]?.n ?? 0) > 0;
}

async function ensureAdminRoleColumn(client: SqlClient) {
  const hasRole = await columnExists(client, "admin_users", "role");
  if (!hasRole) {
    await exec(
      client,
      "ALTER TABLE `admin_users` ADD COLUMN `role` ENUM('ADMIN', 'CALLER', 'TRACKER') NOT NULL DEFAULT 'ADMIN'",
      /duplicate column|already exists|1060/i,
    );
  } else {
    // Widen ENUM for TRACKER even when role already existed as ADMIN|CALLER.
    await exec(
      client,
      "ALTER TABLE `admin_users` MODIFY COLUMN `role` ENUM('ADMIN', 'CALLER', 'TRACKER') NOT NULL DEFAULT 'ADMIN'",
      /duplicate|already exists/i,
    );
  }
  await rememberSchemaMigration(client, ROLE_MIGRATION);
  await rememberSchemaMigration(client, TRACKER_MIGRATION);
}

async function ensureCallOutcomeColumns(client: SqlClient) {
  const hasOutcome = await columnExists(client, "orders", "callOutcome");
  if (!hasOutcome) {
    await exec(
      client,
      "ALTER TABLE `orders` ADD COLUMN `callOutcome` ENUM('NONE', 'CONFIRMED', 'CANCELLED', 'CALLBACK') NOT NULL DEFAULT 'NONE'",
      /duplicate column|already exists|1060/i,
    );
  }
  if (!(await columnExists(client, "orders", "calledAt"))) {
    await exec(
      client,
      "ALTER TABLE `orders` ADD COLUMN `calledAt` DATETIME(3) NULL",
      /duplicate column|already exists|1060/i,
    );
  }
  if (!(await columnExists(client, "orders", "calledByEmail"))) {
    await exec(
      client,
      "ALTER TABLE `orders` ADD COLUMN `calledByEmail` VARCHAR(255) NULL",
      /duplicate column|already exists|1060/i,
    );
  }
  if (!(await columnExists(client, "orders", "callAttempts"))) {
    await exec(
      client,
      "ALTER TABLE `orders` ADD COLUMN `callAttempts` INTEGER NOT NULL DEFAULT 0",
      /duplicate column|already exists|1060/i,
    );
  }
  await exec(
    client,
    "CREATE INDEX `orders_callOutcome_idx` ON `orders`(`callOutcome`)",
    /duplicate key|already exists|1061/i,
  );
  await rememberSchemaMigration(client, CALL_OUTCOME_MIGRATION);
}

async function ensureStaffAccounts(client: SqlClient) {
  const adminEmail = (
    process.env.ADMIN_EMAIL ||
    "admin@niramode.com"
  )
    .toLowerCase()
    .trim();
  const adminPassword = process.env.ADMIN_PASSWORD || "admin123";

  const callerEmail = (
    process.env.CALLER_EMAIL ||
    "niramode@niramode.com"
  )
    .toLowerCase()
    .trim();
  const callerPassword = process.env.CALLER_PASSWORD || "caller123";

  const trackerEmail = (
    process.env.TRACKER_EMAIL ||
    "tracking@niramode.com"
  )
    .toLowerCase()
    .trim();
  const trackerPassword = process.env.TRACKER_PASSWORD || "tracking123";

  await upsertStaff(client, adminEmail, adminPassword, "ADMIN");
  await upsertStaff(client, callerEmail, callerPassword, "CALLER");
  await upsertStaff(client, trackerEmail, trackerPassword, "TRACKER");
}

async function upsertStaff(
  client: SqlClient,
  email: string,
  password: string,
  role: "ADMIN" | "CALLER" | "TRACKER",
) {
  if (!email || !password) return;
  const passwordHash = await hash(password, 12);
  const id = `cuid_${createHash("sha1").update(`${role}:${email}`).digest("hex").slice(0, 24)}`;

  try {
    const existing = await client.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM admin_users WHERE email = ${email} LIMIT 1
    `;
    if (existing[0]?.id) {
      // Keep existing passwords; only ensure the role enum value is correct.
      await client.$executeRawUnsafe(
        `UPDATE \`admin_users\` SET role = ? WHERE email = ?`,
        role,
        email,
      );
      return;
    }
    await client.$executeRawUnsafe(
      `INSERT INTO \`admin_users\` (id, email, passwordHash, role, createdAt)
       VALUES (?, ?, ?, ?, NOW(3))`,
      id,
      email,
      passwordHash,
      role,
    );
  } catch (error) {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "warn",
        message: `staff upsert failed for ${role}: ${
          error instanceof Error ? error.message : String(error)
        }`.slice(0, 800),
      }),
    );
  }
}

async function rememberSchemaMigration(client: SqlClient, migrationName: string) {
  const checksum = migrationChecksum(migrationName);
  if (!checksum || !/^[A-Za-z0-9_]+$/.test(migrationName)) return;

  try {
    const rows = await client.$queryRaw<Array<{ finished: Date | null }>>`
      SELECT finished_at AS finished
      FROM _prisma_migrations
      WHERE migration_name = ${migrationName}
      LIMIT 5
    `;
    if (rows.some((row) => row.finished)) return;

    if (rows.length > 0) {
      await client.$executeRawUnsafe(
        `UPDATE \`_prisma_migrations\`
         SET checksum = '${checksum}',
             finished_at = NOW(3),
             rolled_back_at = NULL,
             logs = NULL,
             applied_steps_count = 1
         WHERE migration_name = '${migrationName}'
           AND finished_at IS NULL`,
      );
      return;
    }

    const id = randomUUID();
    await client.$executeRawUnsafe(
      `INSERT INTO \`_prisma_migrations\`
         (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
       VALUES
         ('${id}', '${checksum}', NOW(3), '${migrationName}', NULL, NULL, NOW(3), 1)`,
    );
  } catch {
    // Best-effort bookkeeping only.
  }
}

function migrationChecksum(migrationName: string): string | null {
  try {
    const file = path.join(process.cwd(), "prisma/migrations", migrationName, "migration.sql");
    return createHash("sha256").update(readFileSync(file)).digest("hex");
  } catch {
    return null;
  }
}

async function exec(client: SqlClient, sql: string, ignore: RegExp) {
  try {
    await client.$executeRawUnsafe(sql);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!ignore.test(message)) throw error;
  }
}
