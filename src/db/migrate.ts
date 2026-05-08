import fs from "node:fs";
import path from "node:path";
import { prisma } from "./prisma.js";
import { logger } from "../logger.js";

const migrationsDir = path.resolve(process.cwd(), "prisma", "migrations");

async function ensureMigrationTable(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "_tcgalert_migrations" (
      "name" TEXT NOT NULL PRIMARY KEY,
      "appliedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function getAppliedMigrations(): Promise<Set<string>> {
  const rows = await prisma.$queryRawUnsafe<Array<{ name: string }>>(`SELECT name FROM "_tcgalert_migrations"`);
  return new Set(rows.map((row) => row.name));
}

async function applyMigration(name: string, sql: string): Promise<void> {
  const statements = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }

  await prisma.$executeRawUnsafe(`INSERT INTO "_tcgalert_migrations" ("name") VALUES (?)`, name);
}

async function main(): Promise<void> {
  await ensureMigrationTable();
  const applied = await getAppliedMigrations();
  const migrations = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const migration of migrations) {
    if (applied.has(migration)) {
      logger.info({ migration }, "Migration already applied");
      continue;
    }

    const sqlPath = path.join(migrationsDir, migration, "migration.sql");
    const sql = fs.readFileSync(sqlPath, "utf8");
    logger.info({ migration }, "Applying migration");
    await applyMigration(migration, sql);
  }

  logger.info("Database migrations finished");
}

main()
  .catch((error) => {
    logger.error({ err: error }, "Database migration failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
